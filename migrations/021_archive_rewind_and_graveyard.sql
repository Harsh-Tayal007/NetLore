CREATE INDEX archive_event_rewind_order ON netlore_archive.archive_event (occurred_at DESC)
    WHERE occurred_at IS NOT NULL;
CREATE INDEX archive_evidence_removed_order ON netlore_archive.archive_evidence
    ((coalesce(observed_at, '-infinity'::date)) DESC) WHERE availability = 'removed';

CREATE FUNCTION public.archive_rewind(p_year integer, p_before date, p_slug text, p_position integer)
RETURNS TABLE (slug text, title text, "position" integer, "date" text, detail text, source integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT c.slug, c.title, event.event_no,
        to_char(event.occurred_at, CASE event.precision
            WHEN 'year' THEN 'YYYY' WHEN 'month' THEN 'YYYY-MM' ELSE 'YYYY-MM-DD' END),
        event.detail, event.evidence_no
    FROM public.archive_catalog c
    JOIN netlore_archive.archive_entry e ON e.slug = c.slug
    JOIN netlore_archive.archive_event event
        ON (event.entry_id, event.revision_no) = (e.id, e.current_revision_no)
    WHERE event.occurred_at IS NOT NULL
        AND CASE
            WHEN p_year IS NULL THEN true
            WHEN p_year BETWEEN 1 AND 9999 THEN event.occurred_at >= make_date(p_year, 1, 1)
                AND event.occurred_at < make_date(p_year + 1, 1, 1)
            ELSE false
        END
        AND (p_slug IS NULL OR (event.occurred_at, c.slug, event.event_no) < (p_before, p_slug, p_position))
    ORDER BY event.occurred_at DESC, c.slug DESC, event.event_no DESC
    LIMIT 26;
$$;

CREATE FUNCTION public.archive_graveyard(p_before date, p_slug text, p_position integer)
RETURNS TABLE (slug text, title text, "position" integer, "date" text, context text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT c.slug, c.title, evidence.evidence_no, to_char(evidence.observed_at, 'YYYY-MM-DD'), evidence.context
    FROM public.archive_catalog c
    JOIN netlore_archive.archive_entry e ON e.slug = c.slug
    JOIN netlore_archive.archive_evidence evidence
        ON (evidence.entry_id, evidence.revision_no) = (e.id, e.current_revision_no)
    WHERE evidence.availability = 'removed'
        AND (p_slug IS NULL OR (coalesce(evidence.observed_at, '-infinity'::date), c.slug, evidence.evidence_no)
            < (coalesce(p_before, '-infinity'::date), p_slug, p_position))
    ORDER BY coalesce(evidence.observed_at, '-infinity'::date) DESC, c.slug DESC, evidence.evidence_no DESC
    LIMIT 26;
$$;

REVOKE ALL ON FUNCTION public.archive_rewind(integer,date,text,integer), public.archive_graveyard(date,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_rewind(integer,date,text,integer), public.archive_graveyard(date,text,integer) TO netlore_runtime;
