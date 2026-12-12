CREATE SCHEMA netlore_pack;
REVOKE ALL ON SCHEMA netlore_pack FROM PUBLIC, netlore_runtime;

CREATE TABLE netlore_pack.pack (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug)<=80),
    head integer NOT NULL DEFAULT 1 CHECK (head>0),
    current_no integer,
    state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','withdrawn')),
    CHECK ((state='draft')=(current_no IS NULL) AND current_no<=head)
);
CREATE TABLE netlore_pack.revision (
    pack_id uuid NOT NULL REFERENCES netlore_pack.pack(id),
    number integer NOT NULL CHECK (number>0),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
    description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 1200),
    banner text NOT NULL CHECK (banner IN ('orbit','signal','atlas')),
    fandom_id uuid REFERENCES netlore_fandom.community(id),
    author_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    reviewer_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    published_at timestamptz,
    CHECK (author_id<>reviewer_id),
    PRIMARY KEY (pack_id,number)
);
ALTER TABLE netlore_pack.pack
    ADD FOREIGN KEY (id,head) REFERENCES netlore_pack.revision(pack_id,number) DEFERRABLE INITIALLY DEFERRED,
    ADD FOREIGN KEY (id,current_no) REFERENCES netlore_pack.revision(pack_id,number);
CREATE TABLE netlore_pack.tag (
    pack_id uuid NOT NULL, number integer NOT NULL,
    tag netlore_fandom.slug NOT NULL REFERENCES netlore_fandom.tag(slug),
    FOREIGN KEY (pack_id,number) REFERENCES netlore_pack.revision(pack_id,number),
    PRIMARY KEY (pack_id,number,tag)
);
CREATE TABLE netlore_pack.item (
    pack_id uuid NOT NULL, number integer NOT NULL,
    position integer NOT NULL CHECK (position BETWEEN 1 AND 24),
    slug text NOT NULL,
    resource_id uuid REFERENCES public.resource(id),
    archive_id uuid REFERENCES netlore_archive.archive_entry(id),
    fandom_id uuid REFERENCES netlore_fandom.community(id),
    creator_id uuid REFERENCES netlore_creator.creator(id),
    CHECK (num_nonnulls(resource_id,archive_id,fandom_id,creator_id)=1),
    FOREIGN KEY (pack_id,number) REFERENCES netlore_pack.revision(pack_id,number),
    PRIMARY KEY (pack_id,number,position),
    UNIQUE NULLS NOT DISTINCT (pack_id,number,resource_id,archive_id,fandom_id,creator_id)
);

CREATE VIEW netlore_pack.records AS
    SELECT id, 'resource'::text AS kind, slug, title, description AS summary, NULL::jsonb AS account
    FROM public.directory_resource
    UNION ALL SELECT a.id, 'archive', c.slug, c.title, c.summary, NULL
    FROM public.archive_catalog c JOIN netlore_archive.archive_entry a ON a.slug=c.slug
    UNION ALL SELECT id, 'fandom', slug, title, summary, NULL FROM public.fandom_catalog
    UNION ALL SELECT c.id, 'creator', p.slug, p.title, p.summary, p.accounts[1]
    FROM public.creator_catalog p JOIN netlore_creator.creator c ON c.slug=p.slug;

CREATE VIEW netlore_pack.visible_item AS
    SELECT i.pack_id,i.number,i.position,r.kind,r.slug,r.title,r.summary,r.account
    FROM netlore_pack.item i JOIN netlore_pack.records r ON
        (r.kind,r.id) IN (('resource',i.resource_id),('archive',i.archive_id),('fandom',i.fandom_id),('creator',i.creator_id));

CREATE VIEW public.starter_pack_catalog WITH (security_barrier=true) AS
    SELECT p.slug,r.title,r.description,r.banner,f.slug AS fandom,f.title AS fandom_title,
        profile.handle AS author_handle,profile.display_name AS author_name,
        ARRAY(SELECT t.tag::text FROM netlore_pack.tag t WHERE (t.pack_id,t.number)=(r.pack_id,r.number)) AS tags,
        r.published_at
    FROM netlore_pack.pack p JOIN netlore_pack.revision r ON (r.pack_id,r.number)=(p.id,p.current_no)
    LEFT JOIN public.fandom_catalog f ON f.id=r.fandom_id
    LEFT JOIN public.app_user u ON u.id=r.author_id
    LEFT JOIN public.contributor_profile profile ON profile.handle=u.handle
    WHERE p.state='published' AND r.published_at IS NOT NULL AND (r.fandom_id IS NULL OR f.id IS NOT NULL);
CREATE VIEW public.starter_pack_items WITH (security_barrier=true) AS
    SELECT p.slug AS pack,i.position,i.kind,i.slug,i.title,i.summary,i.account
    FROM public.starter_pack_catalog c JOIN netlore_pack.pack p ON p.slug=c.slug
    JOIN netlore_pack.visible_item i ON (i.pack_id,i.number)=(p.id,p.current_no);
CREATE VIEW public.starter_pack_tags WITH (security_barrier=true) AS
    SELECT t.slug::text,t.name FROM netlore_fandom.tag t
    WHERE EXISTS (SELECT FROM public.starter_pack_catalog p WHERE t.slug::text=ANY(p.tags));
GRANT SELECT ON public.starter_pack_catalog,public.starter_pack_items,public.starter_pack_tags TO netlore_runtime;

DO $$
DECLARE prior text;
BEGIN
    SELECT substring(pg_get_constraintdef(oid) FROM 7) INTO STRICT prior FROM pg_constraint
        WHERE conrelid='public.audit_event'::regclass AND conname='audit_event_target_action_check';
    ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check;
    EXECUTE 'ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK (' || prior ||
        ' OR (target_type=''starter_pack'' AND action=''starter_pack.change'' AND value IN (''create'',''edit'',''publish'',''withdraw'') AND reason_code=''staff_request''))';
END $$;

CREATE FUNCTION public.starter_pack_staff(p_session text,p_slug text,p_after text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN NULL; END IF;
    IF p_slug IS NULL THEN
        RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.slug),'[]') FROM (
            SELECT p.slug,p.state,r.title FROM netlore_pack.pack p
            JOIN netlore_pack.revision r ON (r.pack_id,r.number)=(p.id,p.head)
            WHERE p_after IS NULL OR p.slug>p_after ORDER BY p.slug LIMIT 25
        ) x);
    END IF;
    RETURN (SELECT jsonb_build_object('slug',p.slug,'head',p.head,'current',p.current_no,'state',p.state,
        'title',r.title,'description',r.description,'banner',r.banner,'fandom',f.slug,
        'fandom_title',published_fandom.title,
        'canPublish',actor.staff_role IN ('owner','admin') AND p.head IS DISTINCT FROM p.current_no
            AND r.author_id IS NOT NULL AND r.author_id<>actor.user_id,
        'canWithdraw',actor.staff_role IN ('owner','admin') AND p.state='published',
        'tags',ARRAY(SELECT t.tag::text FROM netlore_pack.tag t WHERE (t.pack_id,t.number)=(p.id,p.head)),
        'items',coalesce((SELECT jsonb_agg(jsonb_build_object('kind',CASE
                WHEN i.resource_id IS NOT NULL THEN 'resource' WHEN i.archive_id IS NOT NULL THEN 'archive'
                WHEN i.fandom_id IS NOT NULL THEN 'fandom' ELSE 'creator' END,
                'slug',i.slug,'title',v.title,'summary',v.summary,'account',v.account) ORDER BY i.position)
            FROM netlore_pack.item i LEFT JOIN netlore_pack.visible_item v USING(pack_id,number,position)
            WHERE (i.pack_id,i.number)=(p.id,p.head)), '[]'))
    FROM netlore_pack.pack p JOIN netlore_pack.revision r ON (r.pack_id,r.number)=(p.id,p.head)
    LEFT JOIN netlore_fandom.community f ON f.id=r.fandom_id
    LEFT JOIN public.fandom_catalog published_fandom ON published_fandom.id=r.fandom_id
    WHERE p.slug=p_slug);
END $$;

CREATE FUNCTION public.starter_pack_mutate(p_session text,p_operation text,p_slug text,p_head integer,payload jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE target_pack netlore_pack.pack%ROWTYPE;
DECLARE revision netlore_pack.revision%ROWTYPE;
DECLARE fandom uuid;
DECLARE inserted integer;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    IF p_operation IN ('publish','withdraw') AND actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    IF p_operation='create' THEN
        INSERT INTO netlore_pack.pack(slug) VALUES(p_slug) RETURNING * INTO target_pack;
    ELSE
        SELECT * INTO target_pack FROM netlore_pack.pack WHERE slug=p_slug FOR UPDATE;
        IF NOT FOUND OR target_pack.head IS DISTINCT FROM p_head THEN RETURN 'conflict'; END IF;
    END IF;

    IF p_operation IN ('create','edit') THEN
        IF coalesce(jsonb_array_length(payload->'items'),0) NOT BETWEEN 1 AND 24
            OR coalesce(jsonb_array_length(payload->'tags'),0)>10 THEN RAISE check_violation; END IF;
        IF payload->>'fandom' IS NOT NULL THEN
            SELECT id INTO fandom FROM public.fandom_catalog WHERE slug=payload->>'fandom';
            IF NOT FOUND THEN RAISE check_violation; END IF;
        END IF;
        IF p_operation='edit' THEN target_pack.head:=target_pack.head+1; END IF;
        INSERT INTO netlore_pack.revision(pack_id,number,title,description,banner,fandom_id,author_id)
            VALUES(target_pack.id,target_pack.head,payload->>'title',payload->>'description',payload->>'banner',fandom,actor.user_id);
        INSERT INTO netlore_pack.tag SELECT target_pack.id,target_pack.head,value FROM jsonb_array_elements_text(payload->'tags');
        INSERT INTO netlore_pack.item(pack_id,number,position,slug,resource_id,archive_id,fandom_id,creator_id)
            SELECT target_pack.id,target_pack.head,i.position,r.slug,
                CASE WHEN r.kind='resource' THEN r.id END, CASE WHEN r.kind='archive' THEN r.id END,
                CASE WHEN r.kind='fandom' THEN r.id END, CASE WHEN r.kind='creator' THEN r.id END
            FROM jsonb_array_elements(payload->'items') WITH ORDINALITY i(value,position)
            JOIN netlore_pack.records r ON r.kind=i.value->>'kind' AND r.slug=i.value->>'slug';
        GET DIAGNOSTICS inserted=ROW_COUNT;
        IF inserted<>jsonb_array_length(payload->'items') THEN RAISE check_violation; END IF;
        UPDATE netlore_pack.pack SET head=target_pack.head WHERE id=target_pack.id;
    ELSIF p_operation='publish' THEN
        IF target_pack.head=target_pack.current_no THEN RETURN 'conflict'; END IF;
        SELECT * INTO STRICT revision FROM netlore_pack.revision WHERE (pack_id,number)=(target_pack.id,target_pack.head);
        IF revision.author_id IS NULL OR revision.author_id=actor.user_id THEN RETURN 'self_review'; END IF;
        IF (revision.fandom_id IS NOT NULL AND NOT EXISTS (SELECT FROM public.fandom_catalog WHERE id=revision.fandom_id))
            OR EXISTS (SELECT FROM netlore_pack.item i LEFT JOIN netlore_pack.visible_item v USING(pack_id,number,position)
                WHERE (i.pack_id,i.number)=(target_pack.id,target_pack.head) AND v.position IS NULL) THEN RETURN 'invalid'; END IF;
        UPDATE netlore_pack.revision SET reviewer_id=actor.user_id,published_at=clock_timestamp()
            WHERE (pack_id,number)=(target_pack.id,target_pack.head);
        UPDATE netlore_pack.pack SET state='published',current_no=head WHERE id=target_pack.id;
    ELSIF p_operation='withdraw' THEN
        IF target_pack.state<>'published' OR target_pack.current_no IS DISTINCT FROM (payload->>'current')::integer THEN RETURN 'conflict'; END IF;
        UPDATE netlore_pack.pack SET state='withdrawn' WHERE id=target_pack.id;
    ELSE RETURN 'invalid';
    END IF;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
        VALUES(actor.user_id,'starter_pack.change','starter_pack',p_slug,p_operation,gen_random_uuid(),'staff_request');
    RETURN 'ok';
EXCEPTION WHEN unique_violation THEN RETURN 'duplicate';
    WHEN check_violation OR foreign_key_violation OR not_null_violation OR data_exception THEN RETURN 'invalid';
END $$;

REVOKE ALL ON FUNCTION public.starter_pack_staff(text,text,text), public.starter_pack_mutate(text,text,text,integer,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.starter_pack_staff(text,text,text), public.starter_pack_mutate(text,text,text,integer,jsonb) TO netlore_runtime;
