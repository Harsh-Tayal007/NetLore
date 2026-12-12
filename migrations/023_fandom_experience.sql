ALTER TABLE netlore_fandom.revision
    ADD COLUMN accent text NOT NULL DEFAULT 'auto' CHECK (accent IN ('auto','violet','teal','amber','rose')),
    ADD COLUMN banner text NOT NULL DEFAULT 'auto' CHECK (banner IN ('auto','orbit','signal','atlas')),
    ADD COLUMN icon text NOT NULL DEFAULT 'auto' CHECK (icon IN ('auto','globe','activity','grid','chat','flag')),
    ADD COLUMN pattern text NOT NULL DEFAULT 'auto' CHECK (pattern IN ('auto','dots','lines','none'));

CREATE INDEX fandom_publication_audit ON public.audit_event (target_id, occurred_at DESC)
    WHERE action = 'fandom.change' AND value = 'publish';

CREATE OR REPLACE VIEW public.fandom_catalog WITH (security_barrier = true) AS
    SELECT c.id, c.slug::text, r.title, r.summary, r.introduction, r.category::text, k.name AS category_name,
        r.search_text, r.number AS revision, profile.handle AS author_handle, profile.display_name AS author_name,
        array(SELECT a.key::text FROM netlore_fandom.alias a WHERE (a.community_id, a.number) = (c.id, r.number) ORDER BY a.key) AS aliases,
        array(SELECT t.name FROM netlore_fandom.tag_assignment a JOIN netlore_fandom.tag t ON t.slug = a.tag
            WHERE (a.community_id, a.number) = (c.id, r.number) ORDER BY t.name, t.slug) AS tags,
        jsonb_build_object('accent',r.accent,'banner',r.banner,'icon',r.icon,'pattern',r.pattern) AS appearance,
        ARRAY(SELECT t.slug::text FROM netlore_fandom.tag_assignment a JOIN netlore_fandom.tag t ON t.slug = a.tag
            WHERE (a.community_id, a.number) = (c.id, r.number) ORDER BY t.name, t.slug) AS tag_slugs,
        (SELECT occurred_at FROM public.audit_event WHERE action='fandom.change' AND value='publish'
            AND target_id=c.slug ORDER BY occurred_at DESC LIMIT 1) AS published_at
    FROM netlore_fandom.community c
    JOIN netlore_fandom.revision r ON (r.community_id, r.number) = (c.id, c.current_no)
    JOIN netlore_fandom.category k ON k.slug = r.category
    LEFT JOIN public.app_user u ON u.id = r.author_id
    LEFT JOIN public.contributor_profile profile ON profile.handle = u.handle
    WHERE c.state = 'published';

-- Extend the existing transaction and authorization checks. The core functions are no longer runtime entry points.
ALTER FUNCTION public.fandom_mutate(text,text,text,integer,jsonb) SET SCHEMA netlore_fandom;
ALTER FUNCTION public.fandom_staff(text,text,text,boolean) SET SCHEMA netlore_fandom;
REVOKE ALL ON FUNCTION netlore_fandom.fandom_mutate(text,text,text,integer,jsonb),
    netlore_fandom.fandom_staff(text,text,text,boolean) FROM PUBLIC, netlore_runtime;

CREATE FUNCTION public.fandom_mutate(p_session text, p_operation text, p_slug text, p_expected integer, p jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE outcome text;
DECLARE appearance jsonb := p->'appearance';
BEGIN
    outcome := netlore_fandom.fandom_mutate(p_session,p_operation,p_slug,p_expected,p);
    IF outcome <> 'ok' OR p_operation NOT IN ('create','edit') THEN RETURN outcome; END IF;
    IF appearance IS NOT NULL AND jsonb_typeof(appearance) <> 'object' THEN RAISE check_violation; END IF;
    UPDATE netlore_fandom.revision r SET
        accent=coalesce(appearance->>'accent',prior.accent,'auto'),
        banner=coalesce(appearance->>'banner',prior.banner,'auto'),
        icon=coalesce(appearance->>'icon',prior.icon,'auto'),
        pattern=coalesce(appearance->>'pattern',prior.pattern,'auto')
    FROM netlore_fandom.community c LEFT JOIN netlore_fandom.revision prior
        ON prior.community_id=c.id AND prior.number=c.head-1
    WHERE c.slug=p_slug AND (r.community_id,r.number)=(c.id,c.head);
    RETURN outcome;
EXCEPTION WHEN check_violation THEN RETURN 'invalid';
END;
$$;

CREATE FUNCTION public.fandom_staff(p_session text, p_slug text, p_after text, p_assigned_only boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE data jsonb := netlore_fandom.fandom_staff(p_session,p_slug,p_after,p_assigned_only);
BEGIN
    IF data IS NULL OR p_slug IS NULL THEN RETURN data; END IF;
    RETURN data || (SELECT jsonb_build_object('appearance',
        jsonb_build_object('accent',r.accent,'banner',r.banner,'icon',r.icon,'pattern',r.pattern))
        FROM netlore_fandom.community c JOIN netlore_fandom.revision r ON (r.community_id,r.number)=(c.id,c.head)
        WHERE c.slug=p_slug);
END;
$$;

CREATE FUNCTION public.fandom_management_access(p_session text, p_slug text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT CASE WHEN p.staff_role IN ('owner','admin','editor') THEN 'staff'
        WHEN EXISTS (SELECT FROM netlore_fandom.moderator m WHERE m.community_id=c.id AND m.user_id=p.user_id) THEN 'assigned' END
    FROM public.platform_context(p_session) p JOIN netlore_fandom.community c ON c.slug=p_slug
    WHERE p.mfa_method='totp';
$$;

CREATE VIEW netlore_fandom.feed_link AS
    SELECT l.proposal_id AS id,c.slug::text AS fandom,'resource'::text AS group_name,l.spoiler,p.slug AS record_slug,
        p.id AS resource_id
    FROM netlore_fandom.community c
    JOIN netlore_fandom.resource_link l ON l.community_id=c.id AND l.approved
    JOIN public.directory_resource p ON p.id=l.target_id
    WHERE c.state='published'
    UNION ALL
    SELECT l.proposal_id,c.slug::text,'archive',l.spoiler,p.slug,NULL::uuid
    FROM netlore_fandom.community c
    JOIN netlore_fandom.archive_link l ON l.community_id=c.id AND l.approved
    JOIN netlore_archive.archive_entry e ON e.id=l.target_id
    JOIN public.archive_catalog p ON p.slug=e.slug
    WHERE c.state='published';

CREATE VIEW public.fandom_feed_index WITH (security_barrier = true) AS
    SELECT id,fandom,group_name,spoiler FROM netlore_fandom.feed_link;
GRANT SELECT ON public.fandom_feed_index TO netlore_runtime;

CREATE FUNCTION public.read_fandom_cards(p_fandom text,p_ids uuid[],p_reveal boolean)
RETURNS TABLE(id uuid, card jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT l.id, CASE WHEN l.group_name='resource' THEN (
        SELECT jsonb_build_object('kind','resource','slug',p.slug,'title',p.title,'summary',p.description,
            'host',p.host,'url',p.canonical_url,'availability',CASE WHEN NOT h.stale THEN h.state ELSE 'unknown' END)
        FROM public.directory_resource p
        LEFT JOIN public.directory_health h ON h.resource_id=p.id AND h.revision=p.revision
        WHERE p.id=l.resource_id
    ) ELSE (
        SELECT jsonb_build_object('kind',document->>'kind','slug',l.record_slug,'title',document#>>'{document,title}',
            'summary',document#>>'{document,summary}','origin',document#>>'{document,origin,status}',
            'event',(SELECT event FROM jsonb_array_elements(document#>'{document,events}') WITH ORDINALITY AS events(event,number)
                WHERE event->>'date' IS NOT NULL ORDER BY event->>'date',number LIMIT 1),'ratio',document->'ratio')
        FROM (SELECT public.read_archive(l.record_slug) AS document) a WHERE document IS NOT NULL
    ) END
    FROM netlore_fandom.feed_link l
    WHERE cardinality(p_ids) <= 12 AND l.fandom=p_fandom AND l.id=ANY(p_ids)
        AND (NOT l.spoiler OR p_reveal IS TRUE AND cardinality(p_ids)=1);
$$;

REVOKE ALL ON FUNCTION public.fandom_mutate(text,text,text,integer,jsonb),public.fandom_staff(text,text,text,boolean),
    public.fandom_management_access(text,text),public.read_fandom_cards(text,uuid[],boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fandom_mutate(text,text,text,integer,jsonb),public.fandom_staff(text,text,text,boolean),
    public.fandom_management_access(text,text),public.read_fandom_cards(text,uuid[],boolean) TO netlore_runtime;
