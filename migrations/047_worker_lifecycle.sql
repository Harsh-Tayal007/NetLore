ALTER TABLE netlore_jobs.worker_heartbeat
    ADD COLUMN terminal_state text CHECK (terminal_state IN ('stopped','failed'));

CREATE OR REPLACE VIEW netlore_jobs.worker_activity AS
SELECT worker_id, started_at, last_seen_at, version,
    CASE
        WHEN terminal_state IS NOT NULL THEN terminal_state
        WHEN last_seen_at <= statement_timestamp() - interval '180 seconds' THEN 'offline'
        WHEN last_seen_at <= statement_timestamp() - interval '90 seconds' THEN 'stale'
        ELSE 'recent'
    END AS heartbeat_state
FROM netlore_jobs.worker_heartbeat;

CREATE FUNCTION netlore_jobs.end_worker(p_worker uuid, p_failed boolean) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    UPDATE netlore_jobs.worker_heartbeat
    SET terminal_state = CASE WHEN p_failed THEN 'failed' ELSE 'stopped' END,
        monitor_ready_at = NULL, inspection_ready_at = NULL
    WHERE worker_id = p_worker AND terminal_state IS NULL;
$$;
REVOKE ALL ON FUNCTION netlore_jobs.end_worker(uuid, boolean) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.netlore_ready(require_worker boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT EXISTS (SELECT FROM public.netlore_migration WHERE version = '047_worker_lifecycle.sql')
      AND (NOT require_worker OR EXISTS (
        SELECT FROM netlore_jobs.worker_heartbeat
        WHERE terminal_state IS NULL AND last_seen_at > statement_timestamp() - interval '90 seconds'
    ));
$$;
