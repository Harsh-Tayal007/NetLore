CREATE FUNCTION public.netlore_ready(require_worker boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT EXISTS (SELECT FROM public.netlore_migration WHERE version = '041_production_readiness.sql')
      AND (NOT require_worker OR EXISTS (
        SELECT FROM netlore_jobs.worker_heartbeat
        WHERE last_seen_at > statement_timestamp() - interval '90 seconds'
      ));
$$;

REVOKE ALL ON FUNCTION public.netlore_ready(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.netlore_ready(boolean) TO netlore_runtime;
