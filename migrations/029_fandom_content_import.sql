-- The importer may read only matched directory records and create validated root taxonomy.
CREATE FUNCTION public.fandom_import_directory(p_session text, p_kind text, p_slug text, p_reference text, p_create boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE result jsonb;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR coalesce(actor.staff_role,'') NOT IN ('owner','admin') THEN
        RETURN jsonb_build_object('state','denied');
    END IF;
    IF NOT p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR char_length(p_slug)>80 THEN RETURN jsonb_build_object('state','invalid'); END IF;
    IF p_kind='category' THEN
        IF p_reference IS NULL OR char_length(p_reference) NOT BETWEEN 1 AND 60 OR p_reference !~ '[[:alnum:]]'
            OR p_reference !~ '^[a-zA-Z0-9 &()-]+$' THEN RETURN jsonb_build_object('state','invalid'); END IF;
        IF p_create THEN
            IF actor.verified_at IS NULL OR actor.verified_at <= clock_timestamp()-interval '5 minutes' THEN
                RETURN jsonb_build_object('state','stale');
            END IF;
            LOCK TABLE public.category IN SHARE ROW EXCLUSIVE MODE;
        END IF;
        SELECT jsonb_build_object('state',CASE WHEN slug=p_slug AND lower(name)=lower(p_reference) THEN 'existing' ELSE 'conflict' END,'slug',slug)
        INTO result FROM public.category WHERE slug=p_slug OR lower(name)=lower(p_reference)
        ORDER BY (slug=p_slug) DESC, slug LIMIT 1;
        IF FOUND OR NOT p_create THEN RETURN coalesce(result,jsonb_build_object('state','missing')); END IF;
        INSERT INTO public.category(slug,name) VALUES(p_slug,p_reference);
        INSERT INTO public.audit_event (actor_id,action,target_type,target_id,value,request_id,reason_code)
            VALUES(actor.user_id,'fandom.change','fandom',p_slug,'directory_category',gen_random_uuid(),'staff_request');
        RETURN jsonb_build_object('state','created','slug',p_slug);
    ELSIF p_kind='tag_alias' AND NOT p_create THEN
        IF EXISTS (SELECT FROM netlore_fandom.tag WHERE
            lower(normalize(regexp_replace(name,' +',' ','g'),NFC))=lower(regexp_replace(p_reference,' +',' ','g'))) THEN
            RETURN jsonb_build_object('state','conflict');
        END IF;
        SELECT jsonb_build_object('state',CASE WHEN tag=p_slug THEN 'existing' ELSE 'conflict' END)
            INTO result FROM netlore_fandom.tag_alias
            WHERE lower(regexp_replace(name,' +',' ','g'))=lower(regexp_replace(p_reference,' +',' ','g'));
        RETURN coalesce(result,jsonb_build_object('state','missing'));
    ELSIF p_kind='resource' AND NOT p_create THEN
        -- A matched canonical URL is reusable even when the directory chose a different slug.
        SELECT jsonb_build_object('slug',r.slug,'state',CASE WHEN r.canonical_url<>p_reference THEN 'conflict'
            WHEN d.id IS NOT NULL THEN 'published' ELSE 'reserved' END)
        INTO result FROM public.resource r LEFT JOIN public.directory_resource d ON d.id=r.id
        WHERE r.slug=p_slug OR r.canonical_url=p_reference ORDER BY (r.slug=p_slug) DESC, r.slug LIMIT 1;
        IF FOUND THEN RETURN result; END IF;
        SELECT jsonb_build_object('slug',v.payload->>'slug','state',CASE WHEN v.payload->>'canonicalUrl'=p_reference THEN 'pending' ELSE 'conflict' END)
        INTO result FROM public.resource_submission v WHERE v.state='pending'
            AND (v.payload->>'slug'=p_slug OR v.payload->>'canonicalUrl'=p_reference)
        ORDER BY (v.payload->>'slug'=p_slug) DESC,v.created_at,v.id LIMIT 1;
        RETURN coalesce(result,jsonb_build_object('state','missing'));
    END IF;
    RETURN jsonb_build_object('state','invalid');
END;
$$;
REVOKE ALL ON FUNCTION public.fandom_import_directory(text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fandom_import_directory(text,text,text,text,boolean) TO netlore_runtime;

DO $$
DECLARE prior text;
BEGIN
    SELECT pg_get_expr(conbin,conrelid) INTO STRICT prior FROM pg_constraint
        WHERE conrelid='public.audit_event'::regclass AND conname='audit_event_target_action_check';
    ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check;
    EXECUTE 'ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK ((' || prior ||
        ') OR (target_type=''fandom'' AND action=''fandom.change'' AND reason_code=''staff_request'' AND value=''directory_category''))';
END;
$$;

