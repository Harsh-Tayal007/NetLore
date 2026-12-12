CREATE TABLE netlore_jobs.inspection_destination (
    health_check_id bigint NOT NULL REFERENCES netlore_jobs.resource_inspection(health_check_id) ON DELETE CASCADE,
    hop smallint NOT NULL CHECK (hop BETWEEN 1 AND 5),
    resource_id uuid NOT NULL,
    revision integer NOT NULL,
    approved_at timestamptz NOT NULL,
    PRIMARY KEY (health_check_id, hop),
    FOREIGN KEY (resource_id, revision) REFERENCES public.resource_revision(resource_id, revision_no) ON DELETE CASCADE
);

CREATE FUNCTION netlore_jobs.resolve_inspection_redirect(p_worker uuid, p_job uuid, p_token uuid, p_key text)
RETURNS TABLE (url text, resource_id uuid, revision integer, approved_at text)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT r.canonical_url, r.id, r.revision, p.approved_at::text
    FROM public.directory_resource r
    JOIN netlore_jobs.monitor_permission p ON p.resource_id = r.id AND p.revision = r.revision
    WHERE r.canonical_url = netlore_jobs.approved_inspection_redirect(p_worker, p_job, p_token, p_key)
        AND p.expires_at > clock_timestamp()
    LIMIT 1;
$$;

CREATE FUNCTION netlore_jobs.finish_monitor_report(
    p_worker uuid, p_id uuid, p_token uuid, p_status integer, p_latency integer, p_reason text,
    p_trace jsonb, p_destinations jsonb
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF NOT netlore_jobs.finish_monitor_inspection(p_worker, p_id, p_token, p_status, p_latency, p_reason, p_trace) THEN
        RETURN false;
    END IF;
    INSERT INTO netlore_jobs.inspection_destination(health_check_id, hop, resource_id, revision, approved_at)
    SELECT h.id, position, approved.resource_id, approved.revision, approved.approved_at
    FROM netlore_jobs.health_check h
    CROSS JOIN jsonb_array_elements(p_destinations) WITH ORDINALITY AS destination(item, position)
    CROSS JOIN LATERAL jsonb_to_record(destination.item) AS approved(resource_id uuid, revision integer, approved_at timestamptz)
    WHERE h.job_id = p_id;
    RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.read_network_inspection(p_slug text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT jsonb_build_object(
        'checkedAt', h.checked_at, 'status', h.status, 'latency', h.latency_ms, 'reason', h.reason_code,
        'trace', jsonb_build_object(
            'stop', report.trace->'stop',
            'hops', (
                SELECT coalesce(jsonb_agg(jsonb_build_object('host', hop->'host', 'status', hop->'status') ORDER BY position), '[]')
                FROM jsonb_array_elements(report.trace->'hops') WITH ORDINALITY AS observed(hop, position)
            ),
            'metadata', CASE WHEN jsonb_typeof(report.trace->'metadata') = 'object' THEN jsonb_build_object(
                'title', report.trace->'metadata'->'title',
                'description', report.trace->'metadata'->'description',
                'contentType', report.trace->'metadata'->'contentType'
            ) END
        )
    )
    FROM public.directory_resource r
    JOIN netlore_jobs.monitor_permission p ON p.resource_id = r.id AND p.revision = r.revision
    JOIN netlore_jobs.health_check h ON h.resource_id = r.id AND h.revision = r.revision
    JOIN netlore_jobs.resource_inspection report ON report.health_check_id = h.id
    WHERE r.slug = p_slug AND p.expires_at > clock_timestamp() AND netlore_jobs.inspection_ready()
        AND h.checked_at >= p.approved_at AND h.checked_at > clock_timestamp() - interval '36 hours'
        AND jsonb_typeof(report.trace->'hops') = 'array'
        AND (SELECT count(*) FROM netlore_jobs.inspection_destination WHERE health_check_id = h.id) =
            greatest(jsonb_array_length(report.trace->'hops') - 1, 0)
        AND NOT EXISTS (
            SELECT FROM netlore_jobs.inspection_destination approved
            WHERE approved.health_check_id = h.id AND NOT EXISTS (
                SELECT FROM public.directory_resource d
                JOIN netlore_jobs.monitor_permission dp ON dp.resource_id = d.id AND dp.revision = d.revision
                WHERE d.id = approved.resource_id AND d.revision = approved.revision
                    AND dp.approved_at = approved.approved_at AND dp.expires_at > clock_timestamp()
            )
        )
    ORDER BY h.checked_at DESC, h.id DESC LIMIT 1;
$$;

REVOKE ALL ON FUNCTION netlore_jobs.resolve_inspection_redirect(uuid, uuid, uuid, text),
    netlore_jobs.finish_monitor_report(uuid, uuid, uuid, integer, integer, text, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON TABLE netlore_jobs.inspection_destination FROM PUBLIC;
