-- Fresh private staging target only. No polling, monitoring or inspection permissions.
BEGIN;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_catalog.pg_roles r WHERE r.rolname = 'netlore_worker' AND r.rolcanlogin
        AND NOT (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
        AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid)
    ) THEN RAISE EXCEPTION 'Dedicated worker login required'; END IF;
END;
$$;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA netlore_jobs FROM netlore_worker;
GRANT USAGE ON SCHEMA netlore_jobs TO netlore_worker;
GRANT EXECUTE ON FUNCTION netlore_jobs.start_schedule(uuid,timestamptz),
    netlore_jobs.finish_schedule(uuid,boolean), netlore_jobs.schedule_due(),
    netlore_jobs.claim(uuid), netlore_jobs.run_claim(uuid,uuid,uuid),
    netlore_jobs.fail_claim(uuid,uuid,uuid) TO netlore_worker;
COMMIT;
