CREATE SCHEMA netlore_fandom;
REVOKE ALL ON SCHEMA netlore_fandom FROM PUBLIC, netlore_runtime;

CREATE DOMAIN netlore_fandom.slug AS text
    CHECK (length(VALUE) BETWEEN 1 AND 80 AND VALUE ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

CREATE TABLE netlore_fandom.category (
    slug netlore_fandom.slug PRIMARY KEY,
    name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 60)
);
CREATE TABLE netlore_fandom.tag (LIKE netlore_fandom.category INCLUDING ALL);
CREATE UNIQUE INDEX fandom_category_name ON netlore_fandom.category (lower(name));
CREATE UNIQUE INDEX fandom_tag_name ON netlore_fandom.tag (lower(name));

CREATE TABLE netlore_fandom.community (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug netlore_fandom.slug NOT NULL UNIQUE CHECK (slug NOT IN ('admin','category','categories','manage','new','search','tag','tags')),
    state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','withdrawn')),
    head integer NOT NULL DEFAULT 1 CHECK (head > 0),
    current_no integer,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK ((state = 'draft' AND current_no IS NULL) OR (state <> 'draft' AND current_no IS NOT NULL AND current_no <= head))
);

CREATE TABLE netlore_fandom.revision (
    community_id uuid NOT NULL REFERENCES netlore_fandom.community(id),
    number integer NOT NULL CHECK (number > 0),
    category netlore_fandom.slug NOT NULL REFERENCES netlore_fandom.category(slug),
    title text NOT NULL CHECK (title = btrim(title) AND length(title) BETWEEN 1 AND 100),
    summary text NOT NULL CHECK (summary = btrim(summary) AND length(summary) BETWEEN 1 AND 300),
    introduction text NOT NULL CHECK (introduction = btrim(introduction) AND length(introduction) BETWEEN 1 AND 3000),
    author_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    reviewer_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    search_text tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('pg_catalog.simple', title), 'A') ||
        setweight(to_tsvector('pg_catalog.simple', summary), 'B')
    ) STORED,
    PRIMARY KEY (community_id, number),
    CHECK (author_id <> reviewer_id)
);
ALTER TABLE netlore_fandom.community
    ADD FOREIGN KEY (id, head) REFERENCES netlore_fandom.revision(community_id, number) DEFERRABLE INITIALLY DEFERRED,
    ADD FOREIGN KEY (id, current_no) REFERENCES netlore_fandom.revision(community_id, number);
CREATE INDEX fandom_public_search ON netlore_fandom.revision USING gin (search_text);
CREATE INDEX fandom_category_lookup ON netlore_fandom.revision (category, community_id, number);
CREATE INDEX fandom_published_slug ON netlore_fandom.community (slug) WHERE state = 'published';

-- Canonical slugs and all previously used aliases share a namespace. Aliases are search terms.
CREATE TABLE netlore_fandom.name_key (
    key netlore_fandom.slug PRIMARY KEY CHECK (key NOT IN ('admin','category','categories','manage','new','search','tag','tags')),
    community_id uuid NOT NULL REFERENCES netlore_fandom.community(id),
    UNIQUE (community_id, key)
);
CREATE TABLE netlore_fandom.alias (
    community_id uuid NOT NULL,
    number integer NOT NULL,
    key netlore_fandom.slug NOT NULL,
    PRIMARY KEY (community_id, number, key),
    FOREIGN KEY (community_id, number) REFERENCES netlore_fandom.revision(community_id, number),
    FOREIGN KEY (community_id, key) REFERENCES netlore_fandom.name_key(community_id, key)
);
CREATE TABLE netlore_fandom.tag_assignment (
    community_id uuid NOT NULL,
    number integer NOT NULL,
    tag netlore_fandom.slug NOT NULL REFERENCES netlore_fandom.tag(slug),
    PRIMARY KEY (community_id, number, tag),
    FOREIGN KEY (community_id, number) REFERENCES netlore_fandom.revision(community_id, number)
);
CREATE TABLE netlore_fandom.moderator (
    community_id uuid NOT NULL REFERENCES netlore_fandom.community(id),
    user_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    PRIMARY KEY (community_id, user_id)
);
CREATE INDEX fandom_moderator_lookup ON netlore_fandom.moderator (user_id, community_id);

CREATE TABLE netlore_fandom.resource_link (
    community_id uuid NOT NULL REFERENCES netlore_fandom.community(id),
    target_id uuid NOT NULL REFERENCES public.resource(id) ON DELETE CASCADE,
    proposed_by text REFERENCES public.app_user(id) ON DELETE SET NULL,
    reviewed_by text REFERENCES public.app_user(id) ON DELETE SET NULL,
    proposal_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    approved boolean NOT NULL DEFAULT false,
    spoiler boolean NOT NULL DEFAULT false,
    PRIMARY KEY (community_id, target_id),
    CHECK (proposed_by <> reviewed_by)
);
CREATE TABLE netlore_fandom.archive_link (LIKE netlore_fandom.resource_link INCLUDING ALL);
ALTER TABLE netlore_fandom.archive_link
    ADD FOREIGN KEY (community_id) REFERENCES netlore_fandom.community(id),
    ADD FOREIGN KEY (target_id) REFERENCES netlore_archive.archive_entry(id) ON DELETE CASCADE,
    ADD FOREIGN KEY (proposed_by) REFERENCES public.app_user(id) ON DELETE SET NULL,
    ADD FOREIGN KEY (reviewed_by) REFERENCES public.app_user(id) ON DELETE SET NULL;
CREATE INDEX fandom_resource_reverse ON netlore_fandom.resource_link (target_id, community_id);
CREATE INDEX fandom_archive_reverse ON netlore_fandom.archive_link (target_id, community_id);

CREATE VIEW public.fandom_catalog WITH (security_barrier = true) AS
    SELECT c.id, c.slug::text, r.title, r.summary, r.introduction, r.category::text, k.name AS category_name,
        r.search_text, r.number AS revision, profile.handle AS author_handle, profile.display_name AS author_name,
        array(SELECT a.key::text FROM netlore_fandom.alias a WHERE (a.community_id, a.number) = (c.id, r.number) ORDER BY a.key) AS aliases,
        array(SELECT t.name FROM netlore_fandom.tag_assignment a JOIN netlore_fandom.tag t ON t.slug = a.tag
            WHERE (a.community_id, a.number) = (c.id, r.number) ORDER BY t.name, t.slug) AS tags
    FROM netlore_fandom.community c
    JOIN netlore_fandom.revision r ON (r.community_id, r.number) = (c.id, c.current_no)
    JOIN netlore_fandom.category k ON k.slug = r.category
    LEFT JOIN public.app_user u ON u.id = r.author_id
    LEFT JOIN public.contributor_profile profile ON profile.handle = u.handle
    WHERE c.state = 'published';
CREATE VIEW public.fandom_resources WITH (security_barrier = true) AS
    SELECT f.slug AS fandom, r.slug, r.title, l.spoiler
    FROM public.fandom_catalog f JOIN netlore_fandom.resource_link l ON l.community_id = f.id AND l.approved
    JOIN public.directory_resource r ON r.id = l.target_id;
CREATE VIEW public.fandom_archive WITH (security_barrier = true) AS
    SELECT f.slug AS fandom, a.slug, a.title, l.spoiler
    FROM public.fandom_catalog f JOIN netlore_fandom.archive_link l ON l.community_id = f.id AND l.approved
    JOIN netlore_archive.archive_entry e ON e.id = l.target_id JOIN public.archive_catalog a ON a.slug = e.slug;
GRANT SELECT ON public.fandom_catalog, public.fandom_resources, public.fandom_archive TO netlore_runtime;

CREATE TABLE public.fandom_follow (
    user_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    community_id uuid NOT NULL REFERENCES netlore_fandom.community(id),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (user_id, community_id)
);
CREATE INDEX fandom_follow_community ON public.fandom_follow (community_id);
ALTER TABLE public.fandom_follow ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fandom_follow FORCE ROW LEVEL SECURITY;
CREATE POLICY fandom_follow_owner ON public.fandom_follow FOR ALL TO netlore_runtime
    USING (user_id = nullif(current_setting('app.user_id', true), ''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')
        AND EXISTS (SELECT FROM public.fandom_catalog f WHERE f.id = community_id));
REVOKE ALL ON public.fandom_follow FROM PUBLIC;
GRANT SELECT, DELETE, INSERT (user_id, community_id) ON public.fandom_follow TO netlore_runtime;

ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check;
ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK (
    (target_type = 'role' AND action IN ('owner.bootstrap','role.grant','role.revoke') AND value IN ('editor','moderator','admin','owner'))
    OR (target_type = 'flag' AND action = 'flag.set' AND value IN ('true','false'))
    OR (target_type = 'resource' AND action = 'resource.seed' AND value = 'local_seed' AND reason_code = 'local_operator')
    OR (target_type = 'resource' AND action = 'resource.publish' AND value IN ('approved','reverted') AND reason_code = 'staff_request')
    OR (target_type = 'submission' AND action = 'resource.review' AND value IN ('approve','reject') AND reason_code = 'staff_request')
    OR (target_type = 'report' AND action = 'resource.report_review' AND value IN ('resolved','dismissed') AND reason_code = 'staff_request')
    OR (target_type = 'invite' AND action = 'contributor.invite' AND value IN ('created','accepted','revoked') AND reason_code = 'staff_request')
    OR (target_type = 'application' AND action = 'contributor.application' AND value IN ('approved','declined') AND reason_code = 'staff_request')
    OR (target_type = 'credit' AND action = 'contributor.credit' AND value = 'revoked' AND reason_code = 'staff_request')
    OR (target_type = 'suggestion' AND action = 'contributor.suggestion' AND value = 'reviewed' AND reason_code = 'staff_request')
    OR (target_type = 'rights' AND action = 'rights.review' AND value IN ('hidden','restored','declined') AND reason_code = 'staff_request')
    OR (target_type = 'account' AND action = 'account.delete' AND value = 'deleted' AND reason_code = 'account_request')
    OR (target_type = 'resource' AND action = 'resource.recheck' AND value = 'queued' AND reason_code = 'staff_request')
    OR (target_type = 'job' AND action = 'job.retry' AND value = 'queued' AND reason_code = 'staff_request')
    OR (target_type = 'archive' AND action IN ('archive.publish','archive.reject','archive.hide','archive.hide_counts')
        AND value ~ '^[1-9][0-9]{0,9}$' AND reason_code = 'staff_request')
    OR (target_type = 'fandom' AND action = 'fandom.change' AND reason_code = 'staff_request'
        AND value IN ('category','tag','create','edit','publish','withdraw','assign','revoke','propose','approve','remove'))
);

CREATE FUNCTION public.fandom_staff(p_session text, p_slug text, p_after text, p_assigned_only boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE global_editor boolean;
DECLARE target netlore_fandom.community%ROWTYPE;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' THEN RETURN NULL; END IF;
    p_assigned_only := coalesce(p_assigned_only, true);
    global_editor := NOT p_assigned_only AND actor.staff_role IN ('owner','admin','editor');
    IF p_slug IS NULL THEN
        IF NOT global_editor AND NOT EXISTS (SELECT FROM netlore_fandom.moderator WHERE user_id = actor.user_id) THEN RETURN NULL; END IF;
        RETURN (SELECT jsonb_build_object(
            'rows', (SELECT coalesce(jsonb_agg(to_jsonb(item) ORDER BY item.slug), '[]') FROM (
                SELECT c.slug, c.state, r.title FROM netlore_fandom.community c
                JOIN netlore_fandom.revision r ON (r.community_id, r.number) = (c.id, c.head)
                WHERE (p_after IS NULL OR c.slug > p_after) AND (global_editor OR
                    EXISTS (SELECT FROM netlore_fandom.moderator m WHERE m.community_id = c.id AND m.user_id = actor.user_id))
                ORDER BY c.slug LIMIT 26
            ) item),
            'categories', (SELECT coalesce(jsonb_agg(to_jsonb(k) ORDER BY name, slug), '[]') FROM netlore_fandom.category k),
            'tags', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY name, slug), '[]') FROM netlore_fandom.tag t)
        ));
    END IF;
    SELECT * INTO target FROM netlore_fandom.community c WHERE c.slug = p_slug;
    IF NOT FOUND OR NOT (global_editor OR EXISTS (SELECT FROM netlore_fandom.moderator m
        WHERE m.community_id = target.id AND m.user_id = actor.user_id)) THEN RETURN NULL; END IF;
    RETURN (SELECT jsonb_build_object(
        'slug', target.slug, 'state', target.state, 'head', target.head, 'published', target.current_no,
        'title', r.title, 'summary', r.summary, 'introduction', r.introduction, 'category', r.category,
        'canPublish', NOT p_assigned_only AND actor.staff_role IN ('owner','admin') AND r.author_id IS DISTINCT FROM actor.user_id,
        'canManage', NOT p_assigned_only AND actor.staff_role IN ('owner','admin'),
        'categories', (SELECT coalesce(jsonb_agg(to_jsonb(k) ORDER BY name, slug), '[]') FROM netlore_fandom.category k),
        'tags', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY name, slug), '[]') FROM netlore_fandom.tag t),
        'draftTags', array(SELECT t.tag FROM netlore_fandom.tag_assignment t WHERE (t.community_id,t.number) = (target.id,target.head) ORDER BY t.tag),
        'aliases', array(SELECT a.key FROM netlore_fandom.alias a WHERE (a.community_id,a.number) = (target.id,target.head) ORDER BY a.key),
        'moderators', CASE WHEN NOT p_assigned_only AND actor.staff_role IN ('owner','admin') THEN
            array(SELECT u.handle FROM netlore_fandom.moderator m JOIN public.app_user u ON u.id = m.user_id
                WHERE m.community_id = target.id ORDER BY u.handle) ELSE ARRAY[]::text[] END,
        'links', (SELECT coalesce(jsonb_agg(to_jsonb(link) ORDER BY link.kind, link.slug NULLS LAST, link.id), '[]') FROM (
            SELECT 'resource' AS kind, l.target_id AS id, l.proposal_id AS token, p.slug, p.title, l.spoiler, l.approved,
                NOT l.approved AND p.slug IS NOT NULL AND l.proposed_by IS DISTINCT FROM actor.user_id AS "canApprove"
            FROM netlore_fandom.resource_link l LEFT JOIN public.directory_resource p ON p.id = l.target_id WHERE l.community_id = target.id
            UNION ALL
            SELECT 'archive', l.target_id, l.proposal_id, p.slug, p.title, l.spoiler, l.approved,
                NOT l.approved AND p.slug IS NOT NULL AND l.proposed_by IS DISTINCT FROM actor.user_id
            FROM netlore_fandom.archive_link l JOIN netlore_archive.archive_entry e ON e.id = l.target_id
            LEFT JOIN public.archive_catalog p ON p.slug = e.slug WHERE l.community_id = target.id
        ) link)
    ) FROM netlore_fandom.revision r WHERE (r.community_id,r.number) = (target.id,target.head));
END;
$$;

CREATE FUNCTION public.fandom_mutate(p_session text, p_operation text, p_slug text, p_expected integer, p jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE manager boolean;
DECLARE global_editor boolean;
DECLARE target netlore_fandom.community%ROWTYPE;
DECLARE aliases text[];
DECLARE tags text[];
DECLARE member_id text;
DECLARE item_id uuid;
DECLARE relation regclass;
DECLARE affected integer;
DECLARE detail text := p_slug;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' THEN RETURN 'denied'; END IF;
    IF actor.verified_at IS NULL OR actor.verified_at <= clock_timestamp() - interval '5 minutes' THEN RETURN 'stale'; END IF;
    manager := actor.staff_role IN ('owner','admin');
    global_editor := manager OR actor.staff_role = 'editor';

    IF p_operation IN ('category','tag') THEN
        IF NOT manager THEN RETURN 'denied'; END IF;
        -- Serialize taxonomy limits so parallel creates cannot bypass them.
        LOCK TABLE netlore_fandom.category IN SHARE ROW EXCLUSIVE MODE;
        IF p_operation = 'category' THEN
            IF (SELECT count(*) FROM netlore_fandom.category) >= 64 THEN RETURN 'limit'; END IF;
            INSERT INTO netlore_fandom.category VALUES (p_slug, p->>'name') ON CONFLICT DO NOTHING;
        ELSE
            IF (SELECT count(*) FROM netlore_fandom.tag) >= 256 THEN RETURN 'limit'; END IF;
            INSERT INTO netlore_fandom.tag VALUES (p_slug, p->>'name') ON CONFLICT DO NOTHING;
        END IF;
        IF NOT FOUND THEN RETURN 'duplicate'; END IF;
    ELSE
        IF p_operation = 'create' THEN
            IF NOT global_editor THEN RETURN 'denied'; END IF;
            INSERT INTO netlore_fandom.community(slug) VALUES (p_slug) ON CONFLICT DO NOTHING RETURNING * INTO target;
            IF NOT FOUND THEN RETURN 'duplicate'; END IF;
        ELSE
            SELECT * INTO target FROM netlore_fandom.community c WHERE c.slug = p_slug FOR UPDATE;
            IF NOT FOUND OR NOT (global_editor OR EXISTS (SELECT FROM netlore_fandom.moderator m
                WHERE m.community_id = target.id AND m.user_id = actor.user_id)) THEN RETURN 'denied'; END IF;
            IF p_expected IS DISTINCT FROM target.head THEN RETURN 'conflict'; END IF;
        END IF;

        IF p_operation IN ('create','edit') THEN
            IF jsonb_typeof(p->'aliases') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'tags') IS DISTINCT FROM 'array'
                OR jsonb_array_length(p->'aliases') > 8 OR jsonb_array_length(p->'tags') > 10 THEN RAISE check_violation; END IF;
            aliases := ARRAY(SELECT DISTINCT value FROM jsonb_array_elements_text(p->'aliases') WHERE value <> p_slug ORDER BY value);
            tags := ARRAY(SELECT DISTINCT value FROM jsonb_array_elements_text(p->'tags') ORDER BY value);
            INSERT INTO netlore_fandom.name_key(key, community_id)
                SELECT key, target.id FROM unnest(aliases || ARRAY[p_slug]) AS name(key) ORDER BY key ON CONFLICT DO NOTHING;
            IF EXISTS (SELECT FROM netlore_fandom.name_key n WHERE n.key = ANY(aliases || ARRAY[p_slug]) AND n.community_id <> target.id)
                THEN RAISE unique_violation; END IF;
            IF p_operation = 'edit' THEN target.head := target.head + 1; END IF;
            INSERT INTO netlore_fandom.revision(community_id, number, category, title, summary, introduction, author_id)
                VALUES (target.id, target.head, p->>'category', p->>'title', p->>'summary', p->>'introduction', actor.user_id);
            INSERT INTO netlore_fandom.alias SELECT target.id, target.head, unnest(aliases);
            INSERT INTO netlore_fandom.tag_assignment SELECT target.id, target.head, unnest(tags);
            UPDATE netlore_fandom.community SET head = target.head, updated_at = clock_timestamp() WHERE id = target.id;
        ELSIF p_operation = 'publish' THEN
            IF NOT manager THEN RETURN 'denied'; END IF;
            IF target.head = target.current_no THEN RETURN 'conflict'; END IF;
            UPDATE netlore_fandom.revision SET reviewer_id = actor.user_id
                WHERE (community_id, number) = (target.id, target.head) AND author_id IS DISTINCT FROM actor.user_id;
            IF NOT FOUND THEN RETURN 'self_review'; END IF;
            UPDATE netlore_fandom.community SET state = 'published', current_no = head, updated_at = clock_timestamp() WHERE id = target.id;
        ELSIF p_operation = 'withdraw' THEN
            IF NOT manager THEN RETURN 'denied'; END IF;
            IF target.state <> 'published' THEN RETURN 'conflict'; END IF;
            UPDATE netlore_fandom.community SET state = 'withdrawn', updated_at = clock_timestamp() WHERE id = target.id;
        ELSIF p_operation IN ('assign','revoke') THEN
            IF NOT manager THEN RETURN 'denied'; END IF;
            SELECT id INTO member_id FROM public.app_user WHERE lower(handle) = lower(p->>'handle');
            IF NOT FOUND THEN RETURN 'invalid'; END IF;
            IF p_operation = 'assign' THEN
                IF (SELECT count(*) FROM netlore_fandom.moderator WHERE community_id = target.id) >= 32 THEN RETURN 'limit'; END IF;
                INSERT INTO netlore_fandom.moderator VALUES (target.id, member_id) ON CONFLICT DO NOTHING;
            ELSE
                DELETE FROM netlore_fandom.moderator WHERE community_id = target.id AND user_id = member_id;
            END IF;
            IF NOT FOUND THEN RETURN 'unchanged'; END IF;
        ELSIF p_operation IN ('propose','approve','remove') THEN
            IF p->>'kind' = 'resource' THEN relation := 'netlore_fandom.resource_link'::regclass;
            ELSIF p->>'kind' = 'archive' THEN relation := 'netlore_fandom.archive_link'::regclass;
            ELSE RETURN 'invalid'; END IF;
            IF p_operation = 'propose' THEN
                IF p->>'kind' = 'resource' THEN
                    SELECT id INTO item_id FROM public.directory_resource WHERE slug = p->>'reference';
                ELSE
                    SELECT e.id INTO item_id FROM public.archive_catalog a JOIN netlore_archive.archive_entry e ON e.slug = a.slug
                        WHERE a.slug = p->>'reference';
                END IF;
                IF item_id IS NULL THEN RETURN 'invalid'; END IF;
                EXECUTE format('SELECT count(*) FROM %s WHERE community_id = $1', relation) INTO affected USING target.id;
                IF affected >= 64 THEN RETURN 'limit'; END IF;
                EXECUTE format('INSERT INTO %s (community_id,target_id,proposed_by,spoiler) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', relation)
                    USING target.id, item_id, actor.user_id, coalesce((p->>'spoiler')::boolean, false);
            ELSE
                item_id := (p->>'id')::uuid;
                IF p_operation = 'approve' THEN
                    IF NOT ((p->>'kind' = 'resource' AND EXISTS (SELECT FROM public.directory_resource WHERE id = item_id))
                         OR (p->>'kind' = 'archive' AND EXISTS (SELECT FROM public.archive_catalog a JOIN netlore_archive.archive_entry e ON e.slug = a.slug WHERE e.id = item_id)))
                        THEN RETURN 'invalid'; END IF;
                    EXECUTE format('UPDATE %s SET approved=true, reviewed_by=$3 WHERE community_id=$1 AND target_id=$2 AND proposal_id=$4 AND NOT approved AND proposed_by IS DISTINCT FROM $3', relation)
                        USING target.id, item_id, actor.user_id, (p->>'token')::uuid;
                ELSE
                    EXECUTE format('DELETE FROM %s WHERE community_id=$1 AND target_id=$2 AND proposal_id=$3', relation)
                        USING target.id, item_id, (p->>'token')::uuid;
                END IF;
            END IF;
            GET DIAGNOSTICS affected = ROW_COUNT;
            IF affected = 0 THEN RETURN CASE p_operation WHEN 'propose' THEN 'duplicate' ELSE 'conflict' END; END IF;
            detail := detail || '/' || (p->>'kind') || '/' || item_id::text;
        ELSE RETURN 'invalid'; END IF;
    END IF;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
        VALUES (actor.user_id,'fandom.change','fandom',detail,p_operation,gen_random_uuid(),'staff_request');
    RETURN 'ok';
EXCEPTION
    WHEN unique_violation THEN RETURN 'duplicate';
    WHEN check_violation OR foreign_key_violation OR not_null_violation OR invalid_text_representation OR invalid_parameter_value THEN RETURN 'invalid';
END;
$$;

REVOKE ALL ON FUNCTION public.fandom_staff(text,text,text,boolean),public.fandom_mutate(text,text,text,integer,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fandom_staff(text,text,text,boolean),public.fandom_mutate(text,text,text,integer,jsonb) TO netlore_runtime;
