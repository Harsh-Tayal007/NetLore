CREATE VIEW public.archive_search_metadata WITH (security_barrier=true) AS
    SELECT p.slug, v.decided_at AS published_at,
        ARRAY(SELECT DISTINCT i.precision FROM netlore_archive.archive_event i
             WHERE (i.entry_id,i.revision_no)=(e.id,e.current_revision_no)) AS precisions
    FROM public.archive_catalog p JOIN netlore_archive.archive_entry e ON e.slug=p.slug
    JOIN netlore_archive.archive_revision v ON (v.entry_id,v.revision_no)=(e.id,e.current_revision_no);
GRANT SELECT ON public.archive_search_metadata TO netlore_runtime;
