ALTER TABLE netlore_jobs.health_check
    ADD COLUMN notifications_created integer CHECK (notifications_created >= 0);
CREATE INDEX monitor_latest_observation ON netlore_jobs.health_check(checked_at DESC);
CREATE INDEX monitor_latest_success ON netlore_jobs.health_check(checked_at DESC) WHERE outcome = 'up';
CREATE INDEX monitor_latest_delivery ON netlore_jobs.health_check(checked_at DESC) WHERE notifications_created IS NOT NULL;
CREATE INDEX job_dead_finished ON netlore_jobs.job(finished_at DESC, id) WHERE state = 'dead';
CREATE INDEX job_done_finished ON netlore_jobs.job(finished_at DESC) WHERE state = 'done';
CREATE INDEX job_recent_enqueued ON netlore_jobs.job(enqueued_at DESC, id);

CREATE OR REPLACE FUNCTION netlore_jobs.notify_availability_transition() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    observation bigint;
    delivered integer;
BEGIN
    SELECT c.id INTO observation FROM netlore_jobs.health_check c
    JOIN public.directory_resource r ON r.id = c.resource_id AND r.revision = c.revision
    WHERE c.resource_id = NEW.resource_id AND c.revision = NEW.revision
        AND c.checked_at = NEW.last_changed_at AND c.outcome = NEW.state
    ORDER BY c.id DESC LIMIT 1;
    IF NOT FOUND THEN RETURN NEW; END IF;

    INSERT INTO public.notification(user_id, kind, resource_id, resource_revision, state, created_at, dedupe_key)
    SELECT w.user_id, 'availability_changed', NEW.resource_id, NEW.revision, NEW.state, NEW.last_changed_at,
        'health:' || observation::text
    FROM public.resource_watch w
    WHERE w.resource_id = NEW.resource_id AND w.notify_on_change AND w.created_at <= NEW.last_changed_at
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS delivered = ROW_COUNT;

    -- Store the aggregate result of the first delivery. Replays cannot replace it with zero.
    UPDATE netlore_jobs.health_check SET notifications_created = delivered
        WHERE id = observation AND notifications_created IS NULL;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.operations_snapshot(p_session text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    actor record;
    measured_at timestamptz := statement_timestamp();
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner', 'admin') OR actor.mfa_method IS DISTINCT FROM 'totp'
        THEN RETURN NULL; END IF;

    RETURN jsonb_build_object(
        'measuredAt', measured_at,
        'canRetry', coalesce(actor.verified_at > measured_at - interval '5 minutes', false),
        'fetchReady', netlore_jobs.monitor_ready(),
        'queue', (
            SELECT jsonb_build_object(
                'queued', count(*) FILTER (WHERE state = 'queued'),
                'running', count(*) FILTER (WHERE state = 'running' AND lease_expires_at > measured_at),
                'expired', count(*) FILTER (WHERE state = 'running' AND lease_expires_at <= measured_at),
                'dead', count(*) FILTER (WHERE state = 'dead'),
                'oldestQueuedAt', min(enqueued_at) FILTER (WHERE state = 'queued')
            ) FROM netlore_jobs.job WHERE state IN ('queued', 'running', 'dead')
        ),
        'lastCompletedAt', (SELECT finished_at FROM netlore_jobs.job WHERE state = 'done' ORDER BY finished_at DESC LIMIT 1),
        'lastCheckAt', (SELECT checked_at FROM netlore_jobs.health_check ORDER BY checked_at DESC LIMIT 1),
        'lastSuccessAt', (SELECT checked_at FROM netlore_jobs.health_check WHERE outcome = 'up' ORDER BY checked_at DESC LIMIT 1),
        'lastDelivery', (
            SELECT jsonb_build_object('at', checked_at, 'created', notifications_created)
            FROM netlore_jobs.health_check WHERE notifications_created IS NOT NULL ORDER BY checked_at DESC LIMIT 1
        ),
        'workers', (SELECT coalesce(jsonb_agg(to_jsonb(w) ORDER BY w."lastSeenAt" DESC, w.id), '[]'::jsonb) FROM (
            SELECT worker_id AS id, last_seen_at AS "lastSeenAt", version, heartbeat_state AS state
            FROM netlore_jobs.worker_activity ORDER BY last_seen_at DESC, worker_id LIMIT 12
        ) w),
        'deadJobs', (SELECT coalesce(jsonb_agg(to_jsonb(j) ORDER BY j."finishedAt" DESC, j.id), '[]'::jsonb) FROM (
            SELECT id, kind, attempts, max_attempts AS "maxAttempts", last_error_code AS "errorCode", finished_at AS "finishedAt"
            FROM netlore_jobs.job WHERE state = 'dead' ORDER BY finished_at DESC, id LIMIT 20
        ) j),
        'recentJobs', (SELECT coalesce(jsonb_agg(to_jsonb(j) ORDER BY j."queuedAt" DESC, j.id), '[]'::jsonb) FROM (
            SELECT id, kind, CASE WHEN state = 'running' AND lease_expires_at <= measured_at THEN 'expired' ELSE state END AS state,
                enqueued_at AS "queuedAt", run_at AS "runAt"
            FROM netlore_jobs.job ORDER BY enqueued_at DESC, id LIMIT 12
        ) j)
    );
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
    OR (target_type = 'job' AND action = 'job.retry' AND value = 'queued' AND reason_code = 'staff_request')
);

CREATE FUNCTION public.retry_dead_job(p_session text, p_id uuid, p_finished_at timestamptz) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    actor record;
    target netlore_jobs.job%ROWTYPE;
    retried_at timestamptz;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner', 'admin') THEN RETURN 'denied'; END IF;
    IF actor.mfa_method IS DISTINCT FROM 'totp' OR actor.verified_at IS NULL
        OR actor.verified_at <= clock_timestamp() - interval '5 minutes' THEN RETURN 'stale'; END IF;

    SELECT * INTO target FROM netlore_jobs.job WHERE id = p_id;
    IF NOT FOUND OR target.state <> 'dead' OR target.finished_at IS DISTINCT FROM p_finished_at THEN RETURN 'changed'; END IF;
    IF target.kind = 'observe_resource' THEN
        PERFORM 1 FROM netlore_jobs.monitor_dispatch WHERE singleton FOR UPDATE;
    ELSE
        PERFORM 1 FROM netlore_jobs.recurring_task WHERE key = 'recover_expired_leases' FOR UPDATE;
    END IF;

    SELECT * INTO target FROM netlore_jobs.job WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR target.state <> 'dead' OR target.finished_at IS DISTINCT FROM p_finished_at THEN RETURN 'changed'; END IF;
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner', 'admin') THEN RETURN 'denied'; END IF;
    retried_at := clock_timestamp();
    IF actor.mfa_method IS DISTINCT FROM 'totp' OR actor.verified_at IS NULL
        OR actor.verified_at <= retried_at - interval '5 minutes' THEN RETURN 'stale'; END IF;

    IF target.kind = 'observe_resource' THEN
        IF NOT netlore_jobs.monitor_ready() THEN RETURN 'disabled'; END IF;
        IF NOT EXISTS (
            SELECT FROM public.directory_resource r JOIN netlore_jobs.monitor_permission p ON p.resource_id = r.id AND p.revision = r.revision
            WHERE r.id = target.resource_id AND r.revision = target.resource_revision
                AND r.host = target.monitor_host AND p.expires_at > retried_at
        ) THEN RETURN 'unapproved'; END IF;
        IF EXISTS (
            SELECT FROM netlore_jobs.job j WHERE j.kind = 'observe_resource' AND j.monitor_host = target.monitor_host
                AND (j.state IN ('queued', 'running') OR greatest(j.enqueued_at, j.finished_at) > retried_at - interval '15 minutes')
        ) THEN RETURN 'limited'; END IF;
    ELSIF EXISTS (
        SELECT FROM netlore_jobs.job j WHERE j.kind = target.kind
            AND (j.state = 'queued' OR (j.state = 'running' AND j.lease_expires_at > retried_at))
    ) THEN RETURN 'limited';
    END IF;

    UPDATE netlore_jobs.job SET state = 'queued', attempts = 0, last_error_code = NULL, finished_at = NULL,
        enqueued_at = retried_at, run_at = retried_at WHERE id = p_id;
    INSERT INTO public.audit_event(actor_id, action, target_type, target_id, value, request_id, reason_code)
    VALUES (actor.user_id, 'job.retry', 'job', p_id::text, 'queued', gen_random_uuid(), 'staff_request');
    RETURN 'queued';
END;
$$;

REVOKE ALL ON FUNCTION public.operations_snapshot(text), public.retry_dead_job(text,uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.operations_snapshot(text), public.retry_dead_job(text,uuid,timestamptz) TO netlore_runtime;
