CREATE FUNCTION public.catalog_transfer_category(p_session text, p_slug text, p_name text, p_parent text, p_apply boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE matched record;
DECLARE parent_id uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR coalesce(actor.staff_role,'') NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    IF p_slug IS NULL OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(p_slug)>80
        OR p_name IS NULL OR length(p_name) NOT BETWEEN 1 AND 100 OR p_name<>btrim(p_name)
        OR p_name ~ '[[:cntrl:]]' THEN RETURN 'invalid'; END IF;
    IF p_apply THEN LOCK TABLE public.category IN SHARE ROW EXCLUSIVE MODE; END IF;
    SELECT c.slug,c.name,p.slug AS parent INTO matched FROM public.category c
        LEFT JOIN public.category p ON p.id=c.parent_id WHERE c.slug=p_slug;
    IF FOUND THEN
        RETURN CASE WHEN matched.name=p_name AND matched.parent IS NOT DISTINCT FROM p_parent THEN 'existing' ELSE 'conflict' END;
    END IF;
    IF p_parent IS NOT NULL THEN
        SELECT id INTO parent_id FROM public.category WHERE slug=p_parent;
        IF NOT FOUND THEN RETURN 'waiting'; END IF;
    END IF;
    IF NOT p_apply THEN RETURN 'missing'; END IF;
    INSERT INTO public.category(slug,name,parent_id) VALUES(p_slug,p_name,parent_id);
    INSERT INTO public.audit_event (actor_id,action,target_type,target_id,value,request_id,reason_code)
        VALUES(actor.user_id,'fandom.change','fandom',p_slug,'directory_category',gen_random_uuid(),'staff_request');
    RETURN 'created';
END;
$$;
REVOKE ALL ON FUNCTION public.catalog_transfer_category(text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_transfer_category(text,text,text,text,boolean) TO netlore_runtime;

CREATE OR REPLACE VIEW public.fandom_public_tag_alias WITH (security_barrier=true) AS
    SELECT alias.tag::text AS tag, alias.name FROM netlore_fandom.tag_alias alias
    WHERE EXISTS (SELECT FROM public.fandom_catalog f WHERE alias.tag::text=ANY(f.tag_slugs))
        OR EXISTS (SELECT FROM public.starter_pack_tags p WHERE p.slug=alias.tag::text);
