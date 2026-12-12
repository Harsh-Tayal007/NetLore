CREATE SCHEMA netlore_creator;
REVOKE ALL ON SCHEMA netlore_creator FROM PUBLIC, netlore_runtime;
CREATE TABLE netlore_creator.creator (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug)<=80),
    head integer NOT NULL DEFAULT 1 CHECK (head>0),
    current_no integer,
    state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','withdrawn')),
    CHECK ((state='draft' AND current_no IS NULL) OR (state<>'draft' AND current_no IS NOT NULL AND current_no<=head))
);
CREATE TABLE netlore_creator.revision (
    creator_id uuid NOT NULL REFERENCES netlore_creator.creator(id), number integer NOT NULL CHECK (number>0),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
    summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 300),
    description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 3000),
    aliases text[] NOT NULL CHECK (cardinality(aliases)<=8),
    classifications text[] NOT NULL CHECK (cardinality(classifications) BETWEEN 1 AND 10 AND classifications <@
        ARRAY['artist','animator','fan-artist','manga-artist','creator','memes','news','translator','reviewer','analyst','commentator','educator','developer','streamer','curator','maintainer']),
    tags text[] NOT NULL CHECK (cardinality(tags)<=10),
    author_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    reviewer_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    published_at timestamptz,
    CHECK (author_id<>reviewer_id), PRIMARY KEY (creator_id,number)
);
ALTER TABLE netlore_creator.creator
    ADD FOREIGN KEY (id,head) REFERENCES netlore_creator.revision(creator_id,number) DEFERRABLE INITIALLY DEFERRED,
    ADD FOREIGN KEY (id,current_no) REFERENCES netlore_creator.revision(creator_id,number);
CREATE TABLE netlore_creator.account (
    creator_id uuid NOT NULL, number integer NOT NULL,
    platform text NOT NULL CHECK (platform IN ('x','youtube','twitch','github','instagram','tumblr','bluesky','website')),
    url text NOT NULL CHECK (length(url)<=2048 AND url ~ '^https://[a-z0-9.-]+(/[^[:space:]]*)?$'),
    handle text NOT NULL CHECK (length(btrim(handle)) BETWEEN 1 AND 100),
    is_primary boolean NOT NULL,
    observed date CHECK (observed <= (statement_timestamp() AT TIME ZONE 'UTC')::date),
    FOREIGN KEY (creator_id,number) REFERENCES netlore_creator.revision(creator_id,number),
    PRIMARY KEY (creator_id,number,url)
);
CREATE UNIQUE INDEX creator_primary_account ON netlore_creator.account(creator_id,number) WHERE is_primary;
CREATE TABLE netlore_creator.account_key (
    url text PRIMARY KEY, creator_id uuid NOT NULL REFERENCES netlore_creator.creator(id)
);
CREATE TABLE netlore_creator.evidence (
    creator_id uuid NOT NULL, number integer NOT NULL,
    url text NOT NULL CHECK (length(url)<=2048 AND url ~ '^https://[a-z0-9.-]+(/[^[:space:]]*)?$'),
    note text NOT NULL CHECK (length(btrim(note)) BETWEEN 1 AND 400),
    FOREIGN KEY (creator_id,number) REFERENCES netlore_creator.revision(creator_id,number),
    PRIMARY KEY (creator_id,number,url)
);
CREATE TABLE netlore_creator.association (
    creator_id uuid NOT NULL, number integer NOT NULL,
    fandom_id uuid REFERENCES netlore_fandom.community(id),
    resource_id uuid REFERENCES public.resource(id),
    archive_id uuid REFERENCES netlore_archive.archive_entry(id),
    CHECK (num_nonnulls(fandom_id,resource_id,archive_id)=1),
    FOREIGN KEY (creator_id,number) REFERENCES netlore_creator.revision(creator_id,number),
    UNIQUE NULLS NOT DISTINCT (creator_id,number,fandom_id,resource_id,archive_id)
);
CREATE INDEX creator_fandom_lookup ON netlore_creator.association(fandom_id,creator_id);
CREATE INDEX creator_resource_lookup ON netlore_creator.association(resource_id);
CREATE INDEX creator_archive_lookup ON netlore_creator.association(archive_id);
CREATE VIEW public.creator_catalog WITH (security_barrier=true) AS
    SELECT c.slug,r.title,r.summary,r.description,r.aliases,r.classifications,r.tags,r.published_at,
        p.handle AS author_handle,p.display_name AS author_name,
        ARRAY(SELECT jsonb_build_object('platform',a.platform,'url',a.url,'handle',a.handle,'primary',a.is_primary,'observed',a.observed)
            FROM netlore_creator.account a WHERE (a.creator_id,a.number)=(c.id,c.current_no) ORDER BY a.is_primary DESC,a.url) AS accounts,
        ARRAY(SELECT jsonb_build_object('url',e.url,'note',e.note) FROM netlore_creator.evidence e WHERE (e.creator_id,e.number)=(c.id,c.current_no) ORDER BY e.url) AS evidence,
        ARRAY(SELECT jsonb_build_object('slug',f.slug,'title',f.title,'kind','fandom') FROM netlore_creator.association a JOIN public.fandom_catalog f ON f.id=a.fandom_id WHERE (a.creator_id,a.number)=(c.id,c.current_no)
            UNION ALL SELECT jsonb_build_object('slug',d.slug,'title',d.title,'kind','resource') FROM netlore_creator.association a JOIN public.directory_resource d ON d.id=a.resource_id WHERE (a.creator_id,a.number)=(c.id,c.current_no)
            UNION ALL SELECT jsonb_build_object('slug',d.slug,'title',d.title,'kind','archive') FROM netlore_creator.association a JOIN netlore_archive.archive_entry e ON e.id=a.archive_id JOIN public.archive_catalog d ON d.slug=e.slug WHERE (a.creator_id,a.number)=(c.id,c.current_no)) AS links
    FROM netlore_creator.creator c JOIN netlore_creator.revision r ON (r.creator_id,r.number)=(c.id,c.current_no)
    LEFT JOIN public.app_user u ON u.id=r.author_id LEFT JOIN public.contributor_profile p ON p.handle=u.handle
    WHERE c.state='published' AND r.published_at IS NOT NULL;
GRANT SELECT ON public.creator_catalog TO netlore_runtime;

DO $$
DECLARE prior text;
BEGIN
    SELECT substring(pg_get_constraintdef(oid) FROM 7) INTO STRICT prior FROM pg_constraint
        WHERE conrelid='public.audit_event'::regclass AND conname='audit_event_target_action_check';
    ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check;
    EXECUTE 'ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK (' || prior ||
        ' OR (target_type=''creator'' AND action=''creator.change'' AND value IN (''create'',''edit'',''publish'',''withdraw'') AND reason_code=''staff_request''))';
END $$;

CREATE FUNCTION public.creator_staff(p_session text,p_slug text,p_query text,p_state text,p_after text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN NULL; END IF;
    IF p_slug IS NULL THEN RETURN (WITH matches AS MATERIALIZED (
        SELECT c.slug,c.state,r.title FROM netlore_creator.creator c JOIN netlore_creator.revision r ON (r.creator_id,r.number)=(c.id,c.head)
        WHERE (p_state IS NULL OR c.state=p_state) AND (coalesce(p_query,'')='' OR strpos(lower(r.title),lower(p_query))>0 OR strpos(c.slug,lower(p_query))>0)
    ) SELECT jsonb_build_object('count',(SELECT count(*) FROM matches),'rows',coalesce((
        SELECT jsonb_agg(to_jsonb(m) ORDER BY m.slug) FROM (SELECT * FROM matches WHERE p_after IS NULL OR slug>p_after ORDER BY slug LIMIT 26) m),'[]')));
    END IF;
    RETURN (SELECT jsonb_build_object('slug',c.slug,'state',c.state,'head',c.head,'current',c.current_no,'title',r.title,
        'summary',r.summary,'description',r.description,'aliases',r.aliases,'tags',r.tags,'classifications',r.classifications,
        'canWithdraw',actor.staff_role IN ('owner','admin'),
        'canPublish',actor.staff_role IN ('owner','admin') AND r.author_id IS DISTINCT FROM actor.user_id AND c.head IS DISTINCT FROM c.current_no,
        'accounts',ARRAY(SELECT jsonb_build_object('platform',a.platform,'url',a.url,'handle',a.handle,'primary',a.is_primary,'observed',a.observed)
            FROM netlore_creator.account a WHERE (a.creator_id,a.number)=(c.id,c.head) ORDER BY a.is_primary DESC,a.url),
        'evidence',ARRAY(SELECT jsonb_build_object('url',e.url,'note',e.note) FROM netlore_creator.evidence e WHERE (e.creator_id,e.number)=(c.id,c.head) ORDER BY e.url),
        'links',ARRAY(SELECT jsonb_build_object('slug',coalesce(f.slug::text,d.slug,e.slug),'kind',
            CASE WHEN f.id IS NOT NULL THEN 'fandom' WHEN d.id IS NOT NULL THEN 'resource' ELSE 'archive' END)
            FROM netlore_creator.association a LEFT JOIN netlore_fandom.community f ON f.id=a.fandom_id
            LEFT JOIN public.resource d ON d.id=a.resource_id LEFT JOIN netlore_archive.archive_entry e ON e.id=a.archive_id
            WHERE (a.creator_id,a.number)=(c.id,c.head)))
        FROM netlore_creator.creator c JOIN netlore_creator.revision r ON (r.creator_id,r.number)=(c.id,c.head) WHERE c.slug=p_slug);
END $$;

CREATE FUNCTION public.creator_mutate(p_session text,p_operation text,p_slug text,p_head integer,p jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE c netlore_creator.creator%ROWTYPE;
DECLARE item jsonb;
DECLARE target uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    IF actor.verified_at IS NULL OR actor.verified_at <= clock_timestamp()-interval '5 minutes' THEN RETURN 'stale'; END IF;
    IF p_operation='create' THEN
        INSERT INTO netlore_creator.creator(slug) VALUES(p_slug) RETURNING * INTO c;
    ELSE
        SELECT * INTO c FROM netlore_creator.creator WHERE slug=p_slug FOR UPDATE;
        IF NOT FOUND OR c.head IS DISTINCT FROM p_head THEN RETURN 'conflict'; END IF;
    END IF;
    IF p_operation IN ('create','edit') THEN
        IF jsonb_array_length(p->'accounts') NOT BETWEEN 1 AND 8 OR jsonb_array_length(p->'evidence') NOT BETWEEN 1 AND 8
            OR jsonb_array_length(p->'links') > 24 THEN RAISE check_violation; END IF;
        IF p_operation='edit' THEN c.head:=c.head+1; END IF;
        INSERT INTO netlore_creator.revision(creator_id,number,title,summary,description,aliases,classifications,tags,author_id)
        VALUES(c.id,c.head,p->>'title',p->>'summary',p->>'description',ARRAY(SELECT jsonb_array_elements_text(p->'aliases')),
            ARRAY(SELECT jsonb_array_elements_text(p->'classifications')),ARRAY(SELECT jsonb_array_elements_text(p->'tags')),actor.user_id);
        FOR item IN SELECT value FROM jsonb_array_elements(p->'accounts') LOOP
            IF (CASE item->>'platform'
                WHEN 'x' THEN (item->>'url') !~ '^https://x\.com/[a-zA-Z0-9_]+$'
                WHEN 'youtube' THEN (item->>'url') !~ '^https://youtube\.com/(@[^/?#]+|(channel|c|user)/[^/?#]+)$'
                WHEN 'twitch' THEN (item->>'url') !~ '^https://twitch\.tv/[a-zA-Z0-9_]+$'
                WHEN 'github' THEN (item->>'url') !~ '^https://github\.com/[a-zA-Z0-9-]+$'
                WHEN 'instagram' THEN (item->>'url') !~ '^https://instagram\.com/[a-zA-Z0-9_.]+$'
                WHEN 'tumblr' THEN (item->>'url') !~ '^https://(tumblr\.com/[a-zA-Z0-9-]+|[a-zA-Z0-9-]+\.tumblr\.com/)$'
                WHEN 'bluesky' THEN (item->>'url') !~ '^https://bsky\.app/profile/[a-zA-Z0-9.:%_-]+$'
                ELSE false END) THEN RAISE check_violation; END IF;
            INSERT INTO netlore_creator.account_key VALUES(item->>'url',c.id) ON CONFLICT DO NOTHING;
            IF EXISTS (SELECT FROM netlore_creator.account_key WHERE url=item->>'url' AND creator_id<>c.id) THEN RAISE unique_violation; END IF;
            INSERT INTO netlore_creator.account VALUES(c.id,c.head,item->>'platform',item->>'url',item->>'handle',(item->>'primary')::boolean,(item->>'observed')::date);
        END LOOP;
        FOR item IN SELECT value FROM jsonb_array_elements(p->'evidence') LOOP
            INSERT INTO netlore_creator.evidence VALUES(c.id,c.head,item->>'url',item->>'note');
        END LOOP;
        IF NOT EXISTS (SELECT FROM netlore_creator.account WHERE (creator_id,number)=(c.id,c.head) AND is_primary)
          OR NOT EXISTS (SELECT FROM netlore_creator.evidence WHERE (creator_id,number)=(c.id,c.head)) THEN RAISE check_violation; END IF;
        FOR item IN SELECT value FROM jsonb_array_elements(p->'links') LOOP
            CASE item->>'kind'
            WHEN 'fandom' THEN SELECT id INTO target FROM public.fandom_catalog WHERE slug=item->>'slug';
                INSERT INTO netlore_creator.association (creator_id,number,fandom_id) VALUES(c.id,c.head,target);
            WHEN 'resource' THEN SELECT id INTO target FROM public.directory_resource WHERE slug=item->>'slug';
                INSERT INTO netlore_creator.association (creator_id,number,resource_id) VALUES(c.id,c.head,target);
            WHEN 'archive' THEN SELECT e.id INTO target FROM netlore_archive.archive_entry e JOIN public.archive_catalog a ON a.slug=e.slug WHERE a.slug=item->>'slug';
                INSERT INTO netlore_creator.association (creator_id,number,archive_id) VALUES(c.id,c.head,target);
            ELSE RAISE check_violation;
            END CASE;
        END LOOP;
        UPDATE netlore_creator.creator SET head=c.head WHERE id=c.id;
    ELSIF p_operation='publish' THEN
        IF actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
        IF c.head=c.current_no THEN RETURN 'conflict'; END IF;
        UPDATE netlore_creator.revision SET reviewer_id=actor.user_id,published_at=clock_timestamp()
            WHERE (creator_id,number)=(c.id,c.head) AND author_id IS DISTINCT FROM actor.user_id;
        IF NOT FOUND THEN RETURN 'self_review'; END IF;
        UPDATE netlore_creator.creator SET state='published',current_no=head WHERE id=c.id;
    ELSIF p_operation='withdraw' THEN
        IF actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
        IF c.state<>'published' THEN RETURN 'conflict'; END IF;
        UPDATE netlore_creator.creator SET state='withdrawn' WHERE id=c.id;
    ELSE RETURN 'invalid'; END IF;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
        VALUES(actor.user_id,'creator.change','creator',p_slug,p_operation,gen_random_uuid(),'staff_request');
    RETURN 'ok';
EXCEPTION WHEN unique_violation THEN RETURN 'duplicate';
    WHEN check_violation OR foreign_key_violation OR not_null_violation OR data_exception THEN RETURN 'invalid';
END $$;
REVOKE ALL ON FUNCTION public.creator_staff(text,text,text,text,text),public.creator_mutate(text,text,text,integer,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.creator_staff(text,text,text,text,text),public.creator_mutate(text,text,text,integer,jsonb) TO netlore_runtime;
