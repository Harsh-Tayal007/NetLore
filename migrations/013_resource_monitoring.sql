ALTER TABLE netlore_jobs.job DROP CONSTRAINT job_kind_check, DROP CONSTRAINT job_payload_check,
    ADD COLUMN resource_id uuid,
    ADD COLUMN resource_revision integer,
    ADD COLUMN monitor_host text,
    ADD COLUMN enqueued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    ADD CONSTRAINT job_monitor_payload CHECK (
        (kind = 'recover_expired_leases' AND payload = '{}'::jsonb
            AND resource_id IS NULL AND resource_revision IS NULL AND monitor_host IS NULL)
        OR (kind = 'observe_resource' AND resource_id IS NOT NULL AND resource_revision IS NOT NULL
            AND monitor_host IS NOT NULL AND length(monitor_host) BETWEEN 1 AND 253
            AND payload = jsonb_build_object('resourceId', resource_id))
    ),
    ADD FOREIGN KEY (resource_id, resource_revision) REFERENCES public.resource_revision(resource_id, revision_no);
CREATE UNIQUE INDEX monitor_active_resource ON netlore_jobs.job(resource_id)
    WHERE kind = 'observe_resource' AND state IN ('queued', 'running');
CREATE INDEX monitor_job_host ON netlore_jobs.job(monitor_host, enqueued_at DESC)
    WHERE kind = 'observe_resource';
CREATE INDEX monitor_job_revision ON netlore_jobs.job(resource_id, resource_revision, enqueued_at DESC)
    WHERE kind = 'observe_resource';
ALTER TABLE netlore_jobs.worker_heartbeat ADD COLUMN monitor_ready_at timestamptz;

CREATE TABLE netlore_jobs.monitor_permission (
    resource_id uuid NOT NULL,
    revision integer NOT NULL,
    approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL CHECK (expires_at > approved_at AND expires_at <= approved_at + interval '7 days'),
    PRIMARY KEY (resource_id, revision),
    FOREIGN KEY (resource_id, revision) REFERENCES public.resource_revision(resource_id, revision_no)
);

CREATE TABLE netlore_jobs.monitor_dispatch (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    next_run_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO netlore_jobs.monitor_dispatch(singleton) VALUES (true);

CREATE TABLE netlore_jobs.health_check (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_id uuid UNIQUE REFERENCES netlore_jobs.job(id) ON DELETE SET NULL,
    resource_id uuid NOT NULL,
    revision integer NOT NULL,
    checked_at timestamptz NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('up','degraded','blocked','redirected','gone','unknown')),
    status integer CHECK (status BETWEEN 200 AND 599),
    latency_ms integer CHECK (latency_ms BETWEEN 0 AND 10000),
    reason_code text NOT NULL CHECK (reason_code IN ('http','timeout','dns_failed','unreachable','not_observed')),
    CHECK (
        (reason_code = 'http' AND status IS NOT NULL AND latency_ms IS NOT NULL)
        OR (reason_code <> 'http' AND status IS NULL AND latency_ms IS NULL)
    ),
    FOREIGN KEY (resource_id, revision) REFERENCES public.resource_revision(resource_id, revision_no)
);
CREATE INDEX monitor_history ON netlore_jobs.health_check(resource_id, revision, checked_at DESC, id DESC);

CREATE TABLE netlore_jobs.resource_health (
    resource_id uuid NOT NULL,
    revision integer NOT NULL,
    state text NOT NULL CHECK (state IN ('up','degraded','blocked','redirected','gone','unknown')),
    state_reason text CHECK (state_reason IN ('http','timeout','dns_failed','unreachable','not_observed')),
    last_checked_at timestamptz NOT NULL,
    last_success_at timestamptz,
    last_changed_at timestamptz,
    candidate text NOT NULL CHECK (candidate IN ('up','degraded','blocked','redirected','gone','unknown')),
    candidate_since timestamptz NOT NULL,
    consecutive_observations integer NOT NULL CHECK (consecutive_observations > 0),
    PRIMARY KEY (resource_id, revision),
    FOREIGN KEY (resource_id, revision) REFERENCES public.resource_revision(resource_id, revision_no)
);

CREATE VIEW public.directory_health WITH (security_barrier = true) AS
    SELECT h.resource_id, h.revision, h.state, h.last_checked_at, h.last_success_at, h.last_changed_at,
        h.last_checked_at <= statement_timestamp() - interval '36 hours' AS stale
    FROM netlore_jobs.resource_health h
    JOIN public.directory_resource r ON r.id = h.resource_id AND r.revision = h.revision;
CREATE VIEW public.directory_health_history WITH (security_barrier = true) AS
    SELECT h.id, h.resource_id, h.revision, h.checked_at, h.outcome, h.status, h.latency_ms, h.reason_code
    FROM netlore_jobs.health_check h
    JOIN public.directory_resource r ON r.id = h.resource_id AND r.revision = h.revision
    WHERE h.checked_at >= statement_timestamp() - interval '90 days';
GRANT SELECT ON public.directory_health, public.directory_health_history TO netlore_runtime;

-- Keep existing workers restricted to the maintenance job they understand.
CREATE OR REPLACE FUNCTION netlore_jobs.claim(p_worker uuid)
RETURNS TABLE (id uuid, lease_token uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH candidate AS (
        SELECT j.id FROM netlore_jobs.job j
        WHERE j.kind = 'recover_expired_leases' AND j.state = 'queued' AND j.run_at <= statement_timestamp()
        ORDER BY j.run_at, j.id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE netlore_jobs.job j
    SET state = 'running', attempts = j.attempts + 1, lease_owner = p_worker,
        lease_token = gen_random_uuid(), lease_expires_at = clock_timestamp() + interval '60 seconds'
    FROM candidate WHERE j.id = candidate.id RETURNING j.id, j.lease_token;
$$;

CREATE FUNCTION netlore_jobs.set_monitor_ready(p_worker uuid, p_ready boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    UPDATE netlore_jobs.worker_heartbeat
    SET monitor_ready_at = CASE WHEN p_ready THEN clock_timestamp() END
    WHERE worker_id = p_worker;
$$;

CREATE FUNCTION netlore_jobs.monitor_ready(p_worker uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
    SELECT EXISTS (
        SELECT FROM netlore_jobs.worker_heartbeat h
        WHERE (p_worker IS NULL OR h.worker_id = p_worker)
            AND h.monitor_ready_at > clock_timestamp() - interval '75 seconds'
            AND h.last_seen_at > clock_timestamp() - interval '90 seconds'
    );
$$;

CREATE FUNCTION netlore_jobs.enqueue_monitor(p_id uuid, p_revision integer, p_host text, p_now timestamptz)
RETURNS uuid LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
    INSERT INTO netlore_jobs.job(kind, payload, run_at, dedupe_key, resource_id, resource_revision, monitor_host)
    SELECT 'observe_resource', jsonb_build_object('resourceId', p_id), p_now,
        'observe_resource:' || gen_random_uuid()::text, p_id, p_revision, p_host
    WHERE EXISTS (
        SELECT FROM public.directory_resource r JOIN netlore_jobs.monitor_permission p
            ON p.resource_id = r.id AND p.revision = r.revision
        WHERE r.id = p_id AND r.revision = p_revision AND r.host = p_host AND p.expires_at > clock_timestamp()
    )
    AND NOT EXISTS (
        SELECT FROM netlore_jobs.job j WHERE j.kind = 'observe_resource'
            AND j.monitor_host = p_host
            AND (j.state IN ('queued','running') OR greatest(j.enqueued_at, j.finished_at) > p_now - interval '15 minutes')
    )
    ON CONFLICT DO NOTHING
    RETURNING id;
$$;

CREATE FUNCTION netlore_jobs.schedule_monitor(p_worker uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    tick timestamptz := clock_timestamp();
    target record;
BEGIN
    IF NOT netlore_jobs.monitor_ready(p_worker) THEN RETURN; END IF;
    PERFORM 1 FROM netlore_jobs.monitor_dispatch
        WHERE singleton AND next_run_at <= tick FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN RETURN; END IF;
    UPDATE netlore_jobs.monitor_dispatch SET next_run_at = tick + interval '1 minute' WHERE singleton;

    FOR target IN
        SELECT DISTINCT ON (r.host) r.id, r.revision, r.host
        FROM public.directory_resource r
        JOIN netlore_jobs.monitor_permission p ON p.resource_id = r.id AND p.revision = r.revision
        WHERE p.expires_at > tick AND NOT EXISTS (
            SELECT FROM netlore_jobs.job j
            WHERE j.kind = 'observe_resource' AND j.resource_id = r.id AND j.resource_revision = r.revision
                AND j.enqueued_at > tick - interval '12 hours' - make_interval(secs => get_byte(uuid_send(r.id), 0) * 14)
        )
        AND NOT EXISTS (
            SELECT FROM netlore_jobs.job j WHERE j.kind = 'observe_resource' AND j.monitor_host = r.host
                AND (j.state IN ('queued','running') OR greatest(j.enqueued_at, j.finished_at) > tick - interval '15 minutes')
        )
        ORDER BY r.host, r.id
        LIMIT 12
    LOOP
        PERFORM netlore_jobs.enqueue_monitor(target.id, target.revision, target.host, tick);
    END LOOP;
END;
$$;

CREATE FUNCTION netlore_jobs.claim_monitor(p_worker uuid)
RETURNS TABLE (id uuid, lease_token uuid, url text)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH candidate AS (
        SELECT j.id FROM netlore_jobs.job j
        WHERE j.kind = 'observe_resource' AND j.state = 'queued' AND j.run_at <= statement_timestamp()
            AND netlore_jobs.monitor_ready(p_worker)
        ORDER BY j.run_at, j.id LIMIT 1 FOR UPDATE SKIP LOCKED
    ), leased AS (
        UPDATE netlore_jobs.job j
        SET state = 'running', attempts = j.attempts + 1, lease_owner = p_worker,
            lease_token = gen_random_uuid(), lease_expires_at = clock_timestamp() + interval '60 seconds'
        FROM candidate WHERE j.id = candidate.id
        RETURNING j.id, j.lease_token, j.resource_id, j.resource_revision
    )
    SELECT l.id, l.lease_token, (
        SELECT r.canonical_url FROM public.directory_resource r
        JOIN netlore_jobs.monitor_permission p ON p.resource_id = r.id AND p.revision = r.revision
        WHERE r.id = l.resource_id AND r.revision = l.resource_revision AND p.expires_at > clock_timestamp()
    ) FROM leased l;
$$;

CREATE FUNCTION netlore_jobs.finish_monitor(p_worker uuid, p_id uuid, p_token uuid, p_status integer, p_latency integer, p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    job netlore_jobs.job%ROWTYPE;
    observed timestamptz;
    measured text;
BEGIN
    SELECT * INTO job FROM netlore_jobs.job j
    WHERE j.id = p_id AND j.kind = 'observe_resource' AND j.state = 'running'
        AND j.lease_owner = p_worker AND j.lease_token = p_token FOR UPDATE;
    observed := clock_timestamp();
    IF NOT FOUND OR job.lease_expires_at <= observed THEN RETURN false; END IF;

    IF p_reason IS NOT NULL AND EXISTS (
        SELECT FROM public.directory_resource r JOIN netlore_jobs.monitor_permission p
            ON p.resource_id = r.id AND p.revision = r.revision
        WHERE r.id = job.resource_id AND r.revision = job.resource_revision AND p.expires_at > observed
    ) THEN
        measured := CASE
            WHEN p_status BETWEEN 200 AND 299 THEN 'up'
            WHEN p_status IN (301,302,303,307,308) THEN 'redirected'
            WHEN p_status IN (401,403,429,451) THEN 'blocked'
            WHEN p_status IN (404,410) THEN 'gone'
            WHEN p_status BETWEEN 500 AND 599 OR p_reason IN ('timeout','dns_failed','unreachable') THEN 'degraded'
            ELSE 'unknown'
        END;
        INSERT INTO netlore_jobs.health_check(job_id, resource_id, revision, checked_at, outcome, status, latency_ms, reason_code)
        VALUES (p_id, job.resource_id, job.resource_revision, observed, measured, p_status, p_latency, p_reason);

        INSERT INTO netlore_jobs.resource_health AS h(resource_id, revision, state, last_checked_at, last_success_at,
            candidate, candidate_since, consecutive_observations)
        VALUES (job.resource_id, job.resource_revision, 'unknown', observed, CASE WHEN measured = 'up' THEN observed END,
            measured, observed, 1)
        ON CONFLICT (resource_id, revision) DO UPDATE SET
            last_checked_at = observed,
            last_success_at = coalesce(EXCLUDED.last_success_at, h.last_success_at),
            candidate = measured,
            candidate_since = CASE WHEN h.candidate = measured THEN h.candidate_since ELSE observed END,
            consecutive_observations = CASE WHEN h.candidate = measured THEN h.consecutive_observations + 1 ELSE 1 END;
        UPDATE netlore_jobs.resource_health h
        SET state = measured, state_reason = p_reason, last_changed_at = observed
        WHERE h.resource_id = job.resource_id AND h.revision = job.resource_revision AND h.state <> measured
            AND h.consecutive_observations >= 3 AND h.candidate_since <= observed - interval '24 hours';
    END IF;

    IF job.lease_expires_at <= clock_timestamp() THEN RAISE EXCEPTION 'Job lease expired.'; END IF;
    UPDATE netlore_jobs.job SET state = 'done', finished_at = observed, last_error_code = NULL,
        lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL WHERE id = p_id;
    RETURN true;
END;
$$;

ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check;
ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK (
    (target_type = 'role' AND action IN ('owner.bootstrap','role.grant','role.revoke') AND value IN ('editor','moderator','admin','owner'))
    OR (target_type = 'flag' AND action = 'flag.set' AND value IN ('true','false'))
    OR (target_type = 'resource' AND action = 'resource.seed' AND value = 'local_seed' AND reason_code = 'local_operator')
    OR (target_type = 'resource' AND action = 'resource.publish' AND value IN ('approved','reverted') AND reason_code = 'staff_request')
    OR (target_type = 'submission' AND action = 'resource.review' AND value IN ('approve','reject') AND reason_code = 'staff_request')
    OR (target_type = 'report' AND action = 'resource.report_review' AND value IN ('resolved','dismissed') AND reason_code = 'staff_request')
    OR (target_type = 'invite' AND action = 'contributor.invite' AND value IN ('created','accepted','revoked') AND reason_code = 'staff_request')
    OR (target_type = 'application' AND action = 'contributor.application' AND value IN ('approved','declined') AND reason_code = 'staff_request')
    OR (target_type = 'credit' AND action = 'contributor.credit' AND value = 'revoked' AND reason_code = 'staff_request')
    OR (target_type = 'suggestion' AND action = 'contributor.suggestion' AND value = 'reviewed' AND reason_code = 'staff_request')
    OR (target_type = 'rights' AND action = 'rights.review' AND value IN ('hidden','restored','declined') AND reason_code = 'staff_request')
    OR (target_type = 'account' AND action = 'account.delete' AND value = 'deleted' AND reason_code = 'account_request')
    OR (target_type = 'resource' AND action = 'resource.recheck' AND value = 'queued' AND reason_code = 'staff_request')
);

CREATE FUNCTION public.resource_recheck_status(p_session text, p_slug text, p_revision integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    IF actor.mfa_method IS DISTINCT FROM 'totp' OR actor.verified_at IS NULL
        OR actor.verified_at <= clock_timestamp() - interval '5 minutes' THEN RETURN 'stale'; END IF;
    IF NOT netlore_jobs.monitor_ready() THEN RETURN 'disabled'; END IF;
    IF NOT EXISTS (
        SELECT FROM public.directory_resource r JOIN netlore_jobs.monitor_permission p
            ON p.resource_id = r.id AND p.revision = r.revision
        WHERE r.slug = p_slug AND r.revision = p_revision AND p.expires_at > clock_timestamp()
    ) THEN RETURN 'unapproved'; END IF;
    RETURN 'ready';
END;
$$;

CREATE FUNCTION public.request_resource_recheck(p_session text, p_slug text, p_revision integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    gate text;
    target record;
    queued uuid;
BEGIN
    gate := public.resource_recheck_status(p_session, p_slug, p_revision);
    IF gate <> 'ready' THEN RETURN gate; END IF;
    PERFORM 1 FROM netlore_jobs.monitor_dispatch WHERE singleton FOR UPDATE;
    gate := public.resource_recheck_status(p_session, p_slug, p_revision);
    IF gate <> 'ready' THEN RETURN gate; END IF;
    SELECT id, host INTO target FROM public.directory_resource WHERE slug = p_slug AND revision = p_revision;
    IF NOT FOUND THEN RETURN 'unapproved'; END IF;
    queued := netlore_jobs.enqueue_monitor(target.id, p_revision, target.host, clock_timestamp());
    IF queued IS NULL THEN RETURN 'limited'; END IF;
    INSERT INTO public.audit_event(actor_id, action, target_type, target_id, value, request_id, reason_code)
    SELECT user_id, 'resource.recheck', 'resource', p_slug, 'queued', queued, 'staff_request'
    FROM public.platform_context(p_session)
    WHERE staff_role IN ('owner','admin') AND mfa_method = 'totp'
        AND verified_at > clock_timestamp() - interval '5 minutes';
    IF NOT FOUND THEN RAISE EXCEPTION 'Staff authorization expired.'; END IF;
    RETURN 'queued';
END;
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA netlore_jobs FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA netlore_jobs FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resource_recheck_status(text,text,integer), public.request_resource_recheck(text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resource_recheck_status(text,text,integer), public.request_resource_recheck(text,text,integer)
TO netlore_runtime;
