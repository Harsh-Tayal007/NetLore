CREATE SCHEMA netlore_jobs;
REVOKE ALL ON SCHEMA netlore_jobs FROM PUBLIC;

CREATE TABLE netlore_jobs.job (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind text NOT NULL CHECK (kind = 'recover_expired_leases'),
    payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (payload = '{}'::jsonb),
    state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'done', 'dead')),
    run_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    attempts integer NOT NULL DEFAULT 0,
    max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 8),
    lease_owner uuid,
    lease_token uuid,
    lease_expires_at timestamptz,
    dedupe_key text NOT NULL UNIQUE CHECK (length(dedupe_key) BETWEEN 1 AND 100),
    last_error_code text CHECK (last_error_code IN ('handler_failed', 'lease_expired')),
    finished_at timestamptz,
    CHECK (attempts BETWEEN 0 AND max_attempts),
    CHECK (state <> 'queued' OR attempts < max_attempts),
    CHECK (state = 'queued' OR attempts > 0),
    CHECK (
        (state = 'running' AND lease_owner IS NOT NULL AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)
        OR (state <> 'running' AND lease_owner IS NULL AND lease_token IS NULL AND lease_expires_at IS NULL)
    ),
    CHECK ((state IN ('done', 'dead')) = (finished_at IS NOT NULL)),
    CHECK (state <> 'dead' OR (attempts = max_attempts AND last_error_code IS NOT NULL))
);
CREATE INDEX job_ready ON netlore_jobs.job(run_at, id) WHERE state = 'queued';
CREATE INDEX job_expired ON netlore_jobs.job(lease_expires_at, id) WHERE state = 'running';
CREATE INDEX job_active_kind ON netlore_jobs.job(kind) WHERE state IN ('queued', 'running');

CREATE TABLE netlore_jobs.recurring_task (
    key text PRIMARY KEY CHECK (key = 'recover_expired_leases'),
    next_run_at timestamptz NOT NULL,
    interval_seconds integer NOT NULL CHECK (interval_seconds BETWEEN 30 AND 86400),
    enabled boolean NOT NULL DEFAULT true
);
INSERT INTO netlore_jobs.recurring_task(key, next_run_at, interval_seconds)
VALUES ('recover_expired_leases', clock_timestamp(), 30);

CREATE TABLE netlore_jobs.worker_heartbeat (
    worker_id uuid PRIMARY KEY,
    started_at timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL CHECK (last_seen_at >= started_at),
    version text NOT NULL CHECK (version ~ '^[0-9][0-9A-Za-z.+-]{0,63}$')
);
CREATE VIEW netlore_jobs.worker_activity AS
SELECT worker_id, started_at, last_seen_at, version,
    CASE
        WHEN last_seen_at <= statement_timestamp() - interval '180 seconds' THEN 'offline'
        WHEN last_seen_at <= statement_timestamp() - interval '90 seconds' THEN 'stale'
        ELSE 'recent'
    END AS heartbeat_state
FROM netlore_jobs.worker_heartbeat;

CREATE FUNCTION netlore_jobs.record_heartbeat(p_worker uuid, p_version text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    INSERT INTO netlore_jobs.worker_heartbeat(worker_id, started_at, last_seen_at, version)
    VALUES (p_worker, statement_timestamp(), statement_timestamp(), p_version)
    ON CONFLICT (worker_id) DO UPDATE SET
        last_seen_at = greatest(netlore_jobs.worker_heartbeat.last_seen_at, EXCLUDED.last_seen_at);
$$;

CREATE FUNCTION netlore_jobs.schedule_due() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    task netlore_jobs.recurring_task%ROWTYPE;
    tick timestamptz := clock_timestamp();
    inserted integer;
    total integer := 0;
BEGIN
    FOR task IN
        SELECT * FROM netlore_jobs.recurring_task
        WHERE enabled AND next_run_at <= tick
        ORDER BY next_run_at, key
        LIMIT 8 FOR UPDATE SKIP LOCKED
    LOOP
        INSERT INTO netlore_jobs.job(kind, run_at, dedupe_key)
        SELECT task.key, tick, task.key || ':' || extract(epoch FROM task.next_run_at)::text
        WHERE NOT EXISTS (
            SELECT FROM netlore_jobs.job j
            WHERE j.kind = task.key AND (j.state = 'queued' OR (j.state = 'running' AND j.lease_expires_at > tick))
        )
        ON CONFLICT (dedupe_key) DO NOTHING;
        GET DIAGNOSTICS inserted = ROW_COUNT;
        total := total + inserted;

        -- Coalesce missed intervals into the current tick after downtime.
        UPDATE netlore_jobs.recurring_task
        SET next_run_at = tick + make_interval(secs => task.interval_seconds)
        WHERE key = task.key;
    END LOOP;
    RETURN total;
END;
$$;

CREATE FUNCTION netlore_jobs.claim(p_worker uuid)
RETURNS TABLE (id uuid, lease_token uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH candidate AS (
        SELECT j.id FROM netlore_jobs.job j
        WHERE j.state = 'queued' AND j.run_at <= statement_timestamp()
        ORDER BY j.run_at, j.id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE netlore_jobs.job j
    SET state = 'running', attempts = j.attempts + 1, lease_owner = p_worker,
        lease_token = gen_random_uuid(), lease_expires_at = clock_timestamp() + interval '60 seconds'
    FROM candidate
    WHERE j.id = candidate.id
    RETURNING j.id, j.lease_token;
$$;

CREATE FUNCTION netlore_jobs.retry_delay(p_attempt integer) RETURNS interval
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
    SELECT make_interval(secs => least(300, 5 * power(2, p_attempt - 1)) * (0.8 + random() * 0.2));
$$;

CREATE FUNCTION netlore_jobs.run_claim(p_worker uuid, p_id uuid, p_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    lease_deadline timestamptz;
    sweep_time timestamptz;
BEGIN
    SELECT j.lease_expires_at INTO lease_deadline
    FROM netlore_jobs.job j
    WHERE j.id = p_id AND j.state = 'running' AND j.lease_owner = p_worker AND j.lease_token = p_token
    FOR UPDATE;
    sweep_time := clock_timestamp();
    IF NOT FOUND OR lease_deadline <= sweep_time THEN RETURN false; END IF;

    -- This checkpoint has a single job kind. Its effects and acknowledgement commit together.
    WITH expired AS (
        SELECT j.id FROM netlore_jobs.job j
        WHERE j.state = 'running' AND j.lease_expires_at <= sweep_time
        ORDER BY j.lease_expires_at, j.id LIMIT 50 FOR UPDATE SKIP LOCKED
    )
    UPDATE netlore_jobs.job j
    SET state = CASE WHEN j.attempts = j.max_attempts THEN 'dead' ELSE 'queued' END,
        run_at = CASE WHEN j.attempts = j.max_attempts THEN j.run_at
            ELSE sweep_time + netlore_jobs.retry_delay(j.attempts) END,
        finished_at = CASE WHEN j.attempts = j.max_attempts THEN sweep_time END,
        last_error_code = 'lease_expired',
        lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL
    FROM expired
    WHERE j.id = expired.id;

    IF lease_deadline <= clock_timestamp() THEN RAISE EXCEPTION 'Job lease expired.'; END IF;
    UPDATE netlore_jobs.job
    SET state = 'done', finished_at = clock_timestamp(), last_error_code = NULL,
        lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL
    WHERE id = p_id;
    RETURN true;
END;
$$;

CREATE FUNCTION netlore_jobs.fail_claim(p_worker uuid, p_id uuid, p_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    claimed netlore_jobs.job%ROWTYPE;
    failed_at timestamptz;
BEGIN
    SELECT * INTO claimed FROM netlore_jobs.job j
    WHERE j.id = p_id AND j.state = 'running' AND j.lease_owner = p_worker AND j.lease_token = p_token
    FOR UPDATE;
    failed_at := clock_timestamp();
    IF NOT FOUND OR claimed.lease_expires_at <= failed_at THEN RETURN false; END IF;

    UPDATE netlore_jobs.job
    SET state = CASE WHEN claimed.attempts = claimed.max_attempts THEN 'dead' ELSE 'queued' END,
        run_at = CASE WHEN claimed.attempts = claimed.max_attempts THEN claimed.run_at
            ELSE failed_at + netlore_jobs.retry_delay(claimed.attempts) END,
        finished_at = CASE WHEN claimed.attempts = claimed.max_attempts THEN failed_at END,
        last_error_code = 'handler_failed',
        lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL
    WHERE id = p_id;
    RETURN true;
END;
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA netlore_jobs FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA netlore_jobs FROM PUBLIC;
