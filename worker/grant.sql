-- Run after applying all migrations as the migration owner. Provision netlore_worker separately.
BEGIN;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_catalog.pg_roles r
        WHERE r.rolname = 'netlore_worker' AND r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolcreaterole
            AND NOT r.rolcreatedb AND NOT r.rolreplication AND NOT r.rolbypassrls
            AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid)
    ) THEN
        RAISE EXCEPTION 'Expected a dedicated unprivileged netlore_worker login without role memberships.';
    END IF;
END;
$$;
GRANT USAGE ON SCHEMA netlore_jobs TO netlore_worker;
GRANT EXECUTE ON FUNCTION netlore_jobs.record_heartbeat(uuid, text), netlore_jobs.end_worker(uuid, boolean), netlore_jobs.schedule_due(),
    netlore_jobs.claim(uuid), netlore_jobs.run_claim(uuid, uuid, uuid), netlore_jobs.fail_claim(uuid, uuid, uuid),
    netlore_jobs.set_monitor_ready(uuid, boolean), netlore_jobs.schedule_monitor(uuid), netlore_jobs.claim_monitor(uuid),
    netlore_jobs.finish_monitor(uuid, uuid, uuid, integer, integer, text),
    netlore_jobs.set_inspection_ready(uuid, boolean),
    netlore_jobs.approved_inspection_redirect(uuid, uuid, uuid, text),
    netlore_jobs.finish_monitor_inspection(uuid, uuid, uuid, integer, integer, text, jsonb),
    netlore_jobs.resolve_inspection_redirect(uuid, uuid, uuid, text),
    netlore_jobs.finish_monitor_report(uuid, uuid, uuid, integer, integer, text, jsonb, jsonb)
TO netlore_worker;
COMMIT;
