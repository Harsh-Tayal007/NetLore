ALTER TABLE public.collection_share
    ALTER COLUMN collection_id DROP NOT NULL,
    DROP CONSTRAINT collection_share_records_check,
    ADD COLUMN bookmark_snapshot jsonb,
    ADD COLUMN source_bookmarks uuid[],
    ADD COLUMN expires_at timestamptz,
    ADD COLUMN revoked_at timestamptz,
    ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    ADD CONSTRAINT collection_share_payload_check CHECK (
      CASE WHEN bookmark_snapshot IS NULL THEN
        collection_id IS NOT NULL AND cardinality(records) BETWEEN 1 AND 30 AND array_position(records,NULL) IS NULL
        AND array_to_string(records,',') ~ '^((resource|archive|fandom|creator|pack|lost):[a-z0-9][a-z0-9-]{0,79})(,((resource|archive|fandom|creator|pack|lost):[a-z0-9][a-z0-9-]{0,79}))*$'
      WHEN jsonb_typeof(bookmark_snapshot) = 'array' THEN
        cardinality(records) = 0 AND octet_length(bookmark_snapshot::text) <= 512000
        AND cardinality(source_bookmarks) BETWEEN 0 AND 30
        AND (CASE WHEN revoked_at IS NULL THEN jsonb_array_length(bookmark_snapshot) BETWEEN 1 AND 30
                  ELSE jsonb_array_length(bookmark_snapshot) = 0 END)
      ELSE false END
    );

GRANT UPDATE (title, bookmark_snapshot, source_bookmarks, expires_at, revoked_at, updated_at) ON public.collection_share TO netlore_runtime;

CREATE OR REPLACE FUNCTION public.read_collection_share(p_token uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH snapshot AS MATERIALIZED (
    SELECT title, records, bookmark_snapshot, created_at, updated_at
    FROM public.collection_share
    WHERE token = p_token AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > statement_timestamp())
  ), published AS (
    SELECT 'resource'::text AS kind, slug AS key, title FROM public.directory_resource
    UNION ALL SELECT 'archive',slug,title FROM public.archive_catalog
    UNION ALL SELECT 'fandom',slug,title FROM public.fandom_catalog
    UNION ALL SELECT 'creator',slug,title FROM public.creator_catalog
    UNION ALL SELECT 'pack',slug,title FROM public.starter_pack_catalog
    UNION ALL SELECT 'lost',id::text,title FROM public.lost_catalog
  )
  SELECT CASE WHEN s.bookmark_snapshot IS NULL THEN
    jsonb_build_object('title',s.title,'records',coalesce((
      SELECT jsonb_agg(jsonb_build_object('kind',p.kind,'key',p.key,'title',p.title) ORDER BY chosen.position)
      FROM unnest(s.records) WITH ORDINALITY chosen(ref,position)
      JOIN published p ON (p.kind,p.key)=(split_part(chosen.ref,':',1),split_part(chosen.ref,':',2))
    ),'[]'))
  ELSE jsonb_build_object('title',s.title,'createdAt',s.created_at,'updatedAt',s.updated_at,'bookmarks',coalesce((
    SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'url',item.value->'url','title',item.value->'title','note',item.value->'note',
      'tags',item.value->'tags','folder',item.value->'folder'
    )) ORDER BY item.position)
    FROM jsonb_array_elements(s.bookmark_snapshot) WITH ORDINALITY item(value,position)
    WHERE NOT (item.value ? 'ref') OR EXISTS (
      SELECT 1 FROM published p
      WHERE (p.kind,p.key)=(split_part(item.value->>'ref',':',1),split_part(item.value->>'ref',':',2))
    )
  ),'[]')) END
  FROM snapshot s;
$$;
REVOKE ALL ON FUNCTION public.read_collection_share(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_collection_share(uuid) TO netlore_runtime;
