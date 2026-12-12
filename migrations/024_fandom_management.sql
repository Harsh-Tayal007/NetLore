CREATE FUNCTION public.list_fandom_management(p_session text,p_query text,p_state text,p_category text,p_after text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    WITH allowed AS (
        SELECT 1 FROM public.platform_context(p_session)
        WHERE mfa_method='totp' AND staff_role IN ('owner','admin','editor')
    ), matched AS MATERIALIZED (
        SELECT c.slug,c.state,c.updated_at AS "updatedAt",r.title,k.name AS category,
            jsonb_build_object('accent',r.accent,'banner',r.banner,'icon',r.icon,'pattern',r.pattern) AS appearance
        FROM allowed CROSS JOIN netlore_fandom.community c
        JOIN netlore_fandom.revision r ON (r.community_id,r.number)=(c.id,c.head)
        JOIN netlore_fandom.category k ON k.slug=r.category
        WHERE (p_state IS NULL OR c.state=p_state) AND (p_category IS NULL OR r.category=p_category)
            AND (coalesce(p_query,'')='' OR strpos(lower(r.title),lower(p_query))>0 OR strpos(c.slug,lower(p_query))>0)
    )
    SELECT jsonb_build_object('count',(SELECT count(*) FROM matched),'rows',coalesce((
        SELECT jsonb_agg(to_jsonb(i) ORDER BY i.slug) FROM (
            SELECT * FROM matched WHERE p_after IS NULL OR slug>p_after ORDER BY slug LIMIT 26
        ) i),'[]')) FROM allowed;
$$;
REVOKE ALL ON FUNCTION public.list_fandom_management(text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_fandom_management(text,text,text,text,text) TO netlore_runtime;
