ALTER TABLE netlore_jobs.worker_heartbeat ADD COLUMN inspection_ready_at timestamptz;

CREATE TABLE netlore_jobs.resource_inspection (
    health_check_id bigint PRIMARY KEY REFERENCES netlore_jobs.health_check(id) ON DELETE CASCADE,
    trace jsonb NOT NULL CHECK (jsonb_typeof(trace) = 'object' AND octet_length(trace::text) <= 8192)
);

CREATE FUNCTION netlore_jobs.set_inspection_ready(p_worker uuid, p_ready boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    UPDATE netlore_jobs.worker_heartbeat
    SET inspection_ready_at = CASE WHEN p_ready AND netlore_jobs.monitor_ready(p_worker) THEN clock_timestamp() END
    WHERE worker_id = p_worker;
$$;

CREATE FUNCTION netlore_jobs.inspection_ready(p_worker uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
    SELECT EXISTS (
        SELECT FROM netlore_jobs.worker_heartbeat h
        WHERE (p_worker IS NULL OR h.worker_id = p_worker)
            AND h.inspection_ready_at > clock_timestamp() - interval '75 seconds'
            AND netlore_jobs.monitor_ready(h.worker_id)
    );
$$;

CREATE FUNCTION public.network_tools_ready() RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT netlore_jobs.inspection_ready();
$$;

-- The fingerprint comes from the isolated resolver. Only the current approved URL may be returned.
CREATE FUNCTION netlore_jobs.approved_inspection_redirect(
    p_worker uuid, p_job uuid, p_token uuid, p_key text
) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT target.canonical_url
    FROM public.directory_resource target
    JOIN netlore_jobs.monitor_permission permission
        ON permission.resource_id = target.id AND permission.revision = target.revision
    WHERE permission.expires_at > clock_timestamp()
        AND p_key ~ '^[0-9a-f]{64}$'
        AND p_key = encode(sha256(convert_to(split_part(target.canonical_url, '#', 1), 'UTF8')), 'hex')
        AND netlore_jobs.inspection_ready(p_worker)
        AND EXISTS (
            SELECT FROM netlore_jobs.job j
            JOIN public.directory_resource origin ON origin.id = j.resource_id AND origin.revision = j.resource_revision
            JOIN netlore_jobs.monitor_permission p ON p.resource_id = origin.id AND p.revision = origin.revision
            WHERE j.id = p_job AND j.kind = 'observe_resource' AND j.state = 'running'
                AND j.lease_owner = p_worker AND j.lease_token = p_token AND j.lease_expires_at > clock_timestamp()
                AND p.expires_at > clock_timestamp()
        )
    LIMIT 1;
$$;

CREATE FUNCTION netlore_jobs.finish_monitor_inspection(
    p_worker uuid, p_id uuid, p_token uuid, p_status integer, p_latency integer, p_reason text, p_trace jsonb
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF NOT netlore_jobs.finish_monitor(p_worker, p_id, p_token, p_status, p_latency, p_reason) THEN
        RETURN false;
    END IF;
    INSERT INTO netlore_jobs.resource_inspection(health_check_id, trace)
        SELECT id, p_trace FROM netlore_jobs.health_check WHERE job_id = p_id;
    RETURN true;
END;
$$;

CREATE FUNCTION public.read_network_inspection(p_slug text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT jsonb_build_object(
        'checkedAt', check_row.checked_at, 'status', check_row.status,
        'latency', check_row.latency_ms, 'reason', check_row.reason_code, 'trace', report.trace
    )
    FROM public.directory_resource r
    JOIN netlore_jobs.monitor_permission p ON p.resource_id = r.id AND p.revision = r.revision
    JOIN netlore_jobs.health_check check_row ON check_row.resource_id = r.id AND check_row.revision = r.revision
    JOIN netlore_jobs.resource_inspection report ON report.health_check_id = check_row.id
    WHERE r.slug = p_slug AND p.expires_at > clock_timestamp() AND netlore_jobs.inspection_ready()
        AND check_row.checked_at >= p.approved_at AND check_row.checked_at > clock_timestamp() - interval '36 hours'
    ORDER BY check_row.checked_at DESC, check_row.id DESC LIMIT 1;
$$;

REVOKE ALL ON TABLE netlore_jobs.resource_inspection FROM PUBLIC;
REVOKE ALL ON FUNCTION netlore_jobs.set_inspection_ready(uuid, boolean), netlore_jobs.inspection_ready(uuid),
    netlore_jobs.approved_inspection_redirect(uuid, uuid, uuid, text),
    netlore_jobs.finish_monitor_inspection(uuid, uuid, uuid, integer, integer, text, jsonb),
    public.network_tools_ready(), public.read_network_inspection(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.network_tools_ready(), public.read_network_inspection(text) TO netlore_runtime;
