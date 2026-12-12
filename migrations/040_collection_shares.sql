CREATE TABLE public.collection_share (
    token uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    collection_id uuid NOT NULL,
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100 AND title !~ '[[:cntrl:]]'),
    records text[] NOT NULL CHECK (cardinality(records) BETWEEN 1 AND 30 AND array_position(records,NULL) IS NULL
        AND array_to_string(records,',') ~ '^((resource|archive|fandom|creator|pack|lost):[a-z0-9][a-z0-9-]{0,79})(,((resource|archive|fandom|creator|pack|lost):[a-z0-9][a-z0-9-]{0,79}))*$'),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (collection_id,owner_id) REFERENCES public.collection(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX collection_share_owner_created ON public.collection_share(owner_id,created_at DESC,token);
CREATE INDEX collection_share_collection ON public.collection_share(collection_id,owner_id);
ALTER TABLE public.collection_share ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_share FORCE ROW LEVEL SECURITY;
CREATE POLICY collection_share_owner ON public.collection_share FOR ALL TO netlore_runtime
    USING (owner_id=nullif(current_setting('app.user_id',true),''))
    WITH CHECK (owner_id=nullif(current_setting('app.user_id',true),''));
-- The migration-owned function below can resolve one exact bearer token. The runtime role cannot enumerate snapshots.
CREATE POLICY collection_share_token_reader ON public.collection_share FOR SELECT TO netlore_migrator USING (true);
GRANT SELECT, INSERT, DELETE ON public.collection_share TO netlore_runtime;

CREATE FUNCTION public.read_collection_share(p_token uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT jsonb_build_object('title',s.title,'records',coalesce((
        SELECT jsonb_agg(jsonb_build_object('kind',p.kind,'key',p.key,'title',p.title) ORDER BY chosen.position)
        FROM unnest(s.records) WITH ORDINALITY chosen(ref,position) JOIN (
            SELECT 'resource'::text AS kind,slug AS key,title FROM public.directory_resource
            UNION ALL SELECT 'archive',slug,title FROM public.archive_catalog
            UNION ALL SELECT 'fandom',slug,title FROM public.fandom_catalog
            UNION ALL SELECT 'creator',slug,title FROM public.creator_catalog
            UNION ALL SELECT 'pack',slug,title FROM public.starter_pack_catalog
            UNION ALL SELECT 'lost',id::text,title FROM public.lost_catalog
        ) p ON (p.kind,p.key)=(split_part(chosen.ref,':',1),split_part(chosen.ref,':',2))
    ),'[]')) FROM public.collection_share s WHERE s.token=p_token;
$$;
REVOKE ALL ON FUNCTION public.read_collection_share(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_collection_share(uuid) TO netlore_runtime;
