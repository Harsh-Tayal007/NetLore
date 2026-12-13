-- One bounded summary. The advisory lock and job leases remain authoritative.
CREATE TABLE netlore_jobs.schedule_status (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    run_id uuid NOT NULL,
    tick timestamptz NOT NULL,
    started_at timestamptz NOT NULL,
    succeeded_at timestamptz,
    failed_at timestamptz,
    running boolean NOT NULL
);
REVOKE ALL ON netlore_jobs.schedule_status FROM PUBLIC, netlore_runtime;

CREATE FUNCTION netlore_jobs.start_schedule(p_id uuid, p_tick timestamptz) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH started AS (
        INSERT INTO netlore_jobs.schedule_status AS s (run_id, tick, started_at, running)
        VALUES (p_id, p_tick, clock_timestamp(), true)
        ON CONFLICT (singleton) DO UPDATE SET run_id = p_id, tick = p_tick,
            started_at = clock_timestamp(), running = true
        WHERE s.tick < p_tick
        RETURNING 1
    ) SELECT EXISTS (SELECT FROM started);
$$;

CREATE FUNCTION netlore_jobs.finish_schedule(p_id uuid, p_ok boolean) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH finished AS (
        UPDATE netlore_jobs.schedule_status SET running = false,
            succeeded_at = CASE WHEN p_ok THEN clock_timestamp() ELSE succeeded_at END,
            failed_at = CASE WHEN p_ok THEN failed_at ELSE clock_timestamp() END
        WHERE run_id = p_id AND running RETURNING 1
    ) SELECT EXISTS (SELECT FROM finished);
$$;
REVOKE ALL ON FUNCTION netlore_jobs.start_schedule(uuid,timestamptz),
    netlore_jobs.finish_schedule(uuid,boolean) FROM PUBLIC, netlore_runtime;

CREATE FUNCTION public.scheduled_worker_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT jsonb_build_object(
        'started', started_at, 'success', succeeded_at, 'failure', failed_at,
        'running', running AND started_at > statement_timestamp() - interval '90 seconds',
        'ready', succeeded_at IS NOT NULL AND succeeded_at > statement_timestamp() - interval '90 minutes'
            AND (failed_at IS NULL OR failed_at < succeeded_at)
            AND (NOT running OR started_at > statement_timestamp() - interval '90 seconds')
            AND NOT EXISTS (SELECT FROM netlore_jobs.job
                WHERE kind = 'recover_expired_leases' AND state = 'dead')
    ) FROM netlore_jobs.schedule_status;
$$;
REVOKE ALL ON FUNCTION public.scheduled_worker_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scheduled_worker_status() TO netlore_runtime;
