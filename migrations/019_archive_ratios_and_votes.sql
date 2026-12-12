ALTER TABLE netlore_archive.archive_entry ADD UNIQUE (id, kind);

CREATE FUNCTION netlore_archive.public_source(p_url text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
    SELECT octet_length(p_url) <= 2048
        AND p_url ~ '^https?://[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z][a-z0-9-]*([/?#]|$)'
        AND p_url !~ '[[:space:][:cntrl:]\\]';
$$;

CREATE TABLE netlore_archive.ratio_detail (
    entry_id uuid NOT NULL,
    revision_no integer NOT NULL,
    kind text NOT NULL DEFAULT 'ratio' CHECK (kind = 'ratio'),
    original_source_url text NOT NULL CHECK (netlore_archive.public_source(original_source_url)),
    response_source_url text NOT NULL CHECK (netlore_archive.public_source(response_source_url)),
    relation_kind text NOT NULL CHECK (relation_kind IN ('reply','quote','self')),
    observed_at date NOT NULL CHECK (observed_at BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
    original_likes bigint CHECK (original_likes >= 0),
    reply_likes bigint CHECK (reply_likes >= 0),
    evidence_no integer NOT NULL,
    provenance text NOT NULL DEFAULT 'manual' CHECK (provenance = 'manual'),
    counts_public boolean NOT NULL DEFAULT false,
    PRIMARY KEY (entry_id, revision_no),
    FOREIGN KEY (entry_id, kind) REFERENCES netlore_archive.archive_entry(id, kind),
    FOREIGN KEY (entry_id, revision_no, evidence_no) REFERENCES netlore_archive.archive_evidence(entry_id, revision_no, evidence_no),
    CHECK (original_source_url <> response_source_url),
    CHECK (NOT counts_public OR original_likes IS NOT NULL OR reply_likes IS NOT NULL)
);

CREATE TABLE netlore_archive.archive_vote (
    entry_id uuid NOT NULL,
    revision_no integer NOT NULL,
    kind text NOT NULL DEFAULT 'iconic' CHECK (kind = 'iconic'),
    user_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    value smallint NOT NULL CHECK (value IN (-1,1)),
    PRIMARY KEY (entry_id, revision_no, user_id),
    FOREIGN KEY (entry_id, kind) REFERENCES netlore_archive.archive_entry(id, kind),
    FOREIGN KEY (entry_id, revision_no) REFERENCES netlore_archive.archive_revision(entry_id, revision_no)
);
CREATE INDEX archive_vote_by_user ON netlore_archive.archive_vote(user_id);
ALTER TABLE netlore_archive.ratio_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE netlore_archive.ratio_detail FORCE ROW LEVEL SECURITY;
CREATE POLICY archive_ratio_service ON netlore_archive.ratio_detail TO netlore_migrator USING (true) WITH CHECK (true);
ALTER TABLE netlore_archive.archive_vote ENABLE ROW LEVEL SECURITY;
ALTER TABLE netlore_archive.archive_vote FORCE ROW LEVEL SECURITY;
CREATE POLICY archive_vote_service ON netlore_archive.archive_vote TO netlore_migrator USING (true) WITH CHECK (true);
REVOKE ALL ON netlore_archive.ratio_detail, netlore_archive.archive_vote FROM PUBLIC, netlore_runtime;

-- Keep proposal creation and its optional observation in the same transaction.
CREATE OR REPLACE FUNCTION public.propose_archive(p_session text, p_slug text, p_kind text, p_new boolean,
    p_base integer, p_request uuid, p jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target netlore_archive.archive_entry%ROWTYPE;
DECLARE next_revision integer;
DECLARE created uuid;
DECLARE observation jsonb := p->'ratio';
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    IF p_new IS NULL OR (p_new AND p_base IS NOT NULL) OR p_request IS NULL OR p IS NULL OR octet_length(p::text) > 41000
        OR jsonb_typeof(p->'sources') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'events') IS DISTINCT FROM 'array'
        OR jsonb_typeof(p->'origin') IS DISTINCT FROM 'object' THEN RETURN 'invalid'; END IF;
    IF jsonb_array_length(p->'sources') > 8 OR jsonb_array_length(p->'events') > 12 THEN RETURN 'invalid'; END IF;
    IF observation IS NOT NULL AND (p_kind IS DISTINCT FROM 'ratio' OR jsonb_typeof(observation) <> 'object') THEN RETURN 'invalid'; END IF;
    IF p_new THEN
        INSERT INTO netlore_archive.archive_entry(slug,kind) VALUES (p_slug,p_kind)
        ON CONFLICT (slug) DO NOTHING RETURNING id INTO created;
    END IF;
    SELECT * INTO target FROM netlore_archive.archive_entry e WHERE e.slug = p_slug FOR UPDATE;
    IF NOT FOUND THEN RETURN 'conflict'; END IF;
    IF EXISTS (SELECT FROM netlore_archive.archive_revision r WHERE r.entry_id = target.id
        AND r.request_id = p_request AND r.author_id = actor.user_id) THEN RETURN 'saved'; END IF;
    IF target.state = 'hidden' OR p_kind IS DISTINCT FROM target.kind OR p_base IS DISTINCT FROM target.current_revision_no
        OR (p_new AND created IS NULL) THEN RETURN 'conflict'; END IF;
    SELECT coalesce(max(v.revision_no),0) + 1 INTO next_revision FROM netlore_archive.archive_revision v WHERE v.entry_id = target.id;
    INSERT INTO netlore_archive.archive_revision(entry_id,revision_no,base_revision_no,request_id,author_id,title,summary)
    VALUES (target.id,next_revision,p_base,p_request,actor.user_id,p->>'title',p->>'summary');
    INSERT INTO netlore_archive.archive_evidence(entry_id,revision_no,evidence_no,source_url,context,observed_at,availability)
    SELECT target.id,next_revision,pos,s->>'url',s->>'context',(s->>'observed')::date,s->>'availability'
    FROM jsonb_array_elements(p->'sources') WITH ORDINALITY AS items(s,pos);
    INSERT INTO netlore_archive.archive_event(entry_id,revision_no,event_no,precision,occurred_at,detail,evidence_no)
    SELECT target.id,next_revision,pos,e->>'precision',
        CASE e->>'precision' WHEN 'year' THEN (e->>'date' || '-01-01')::date
            WHEN 'month' THEN (e->>'date' || '-01')::date ELSE (e->>'date')::date END,
        e->>'detail',(e->>'source')::integer FROM jsonb_array_elements(p->'events') WITH ORDINALITY AS items(e,pos);
    INSERT INTO netlore_archive.origin_claim(entry_id,revision_no,status,justification,evidence_no)
    VALUES (target.id,next_revision,p->'origin'->>'status',p->'origin'->>'justification',(p->'origin'->>'source')::integer);
    IF observation IS NOT NULL THEN
        INSERT INTO netlore_archive.ratio_detail(entry_id,revision_no,original_source_url,response_source_url,
            relation_kind,observed_at,original_likes,reply_likes,evidence_no)
        VALUES (target.id,next_revision,observation->>'originalUrl',observation->>'responseUrl',
            observation->>'relation',(observation->>'observed')::date,
            (observation->>'originalLikes')::bigint,(observation->>'responseLikes')::bigint,(observation->>'source')::integer);
    END IF;
    RETURN 'saved';
EXCEPTION WHEN integrity_constraint_violation OR data_exception THEN RETURN 'invalid';
END;
$$;

CREATE FUNCTION netlore_archive.ratio_document(p_entry uuid, p_revision integer, p_staff boolean) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT jsonb_build_object('originalUrl', original_source_url, 'responseUrl', response_source_url,
        'relation', relation_kind, 'observed', observed_at, 'source', evidence_no, 'provenance', provenance,
        'countsPublic', counts_public,
        'originalLikes', CASE WHEN p_staff OR counts_public THEN original_likes::text END,
        'responseLikes', CASE WHEN p_staff OR counts_public THEN reply_likes::text END)
    FROM netlore_archive.ratio_detail WHERE (entry_id,revision_no) = (p_entry,p_revision);
$$;

CREATE OR REPLACE FUNCTION public.read_archive(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT jsonb_build_object('slug', e.slug, 'kind', e.kind, 'revision', e.current_revision_no,
        'document', netlore_archive.document(e.id,e.current_revision_no))
        || coalesce((SELECT jsonb_build_object('ratio', details) FROM
            (SELECT netlore_archive.ratio_document(e.id,e.current_revision_no,false) AS details) d WHERE details IS NOT NULL), '{}')
    FROM netlore_archive.archive_entry e JOIN public.archive_catalog c ON c.slug = e.slug WHERE c.slug = p_slug;
$$;

CREATE FUNCTION public.archive_review_detail(p_session text, p_slug text, p_revision integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE item jsonb := public.archive_staff(p_session,p_slug,NULL,p_revision);
DECLARE observation jsonb;
BEGIN
    IF item->'selected'->>'number' IS NULL OR p_slug IS NULL THEN RETURN item; END IF;
    SELECT netlore_archive.ratio_document(e.id,(item->'selected'->>'number')::integer,true)
    INTO observation FROM netlore_archive.archive_entry e WHERE e.slug = p_slug;
    IF observation IS NULL THEN RETURN item; END IF;
    RETURN jsonb_set(item,'{selected,ratio}',observation);
END;
$$;

CREATE FUNCTION public.publish_archive_counts(p_session text, p_slug text, p_revision integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE outcome text;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    outcome := public.decide_archive(p_session,p_slug,p_revision,'publish');
    IF outcome <> 'ok' THEN RETURN outcome; END IF;
    UPDATE netlore_archive.ratio_detail d SET counts_public = true
    FROM netlore_archive.archive_entry e
    WHERE e.slug = p_slug AND (d.entry_id,d.revision_no) = (e.id,p_revision)
        AND (d.original_likes IS NOT NULL OR d.reply_likes IS NOT NULL);
    IF NOT FOUND THEN RAISE check_violation; END IF;
    RETURN outcome;
EXCEPTION WHEN check_violation THEN RETURN 'invalid';
END;
$$;

CREATE FUNCTION public.list_notable_archive(p_limit integer)
RETURNS TABLE (slug text,title text,summary text,score integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT c.slug, c.title, c.summary, coalesce(sum(v.value),0)::integer
    FROM public.archive_catalog c
    JOIN netlore_archive.archive_entry e ON e.slug = c.slug AND c.kind = 'iconic'
    LEFT JOIN netlore_archive.archive_vote v ON (v.entry_id,v.revision_no) = (e.id,e.current_revision_no)
    GROUP BY e.id,c.slug,c.title,c.summary
    ORDER BY coalesce(sum(v.value),0) DESC, e.id
    LIMIT CASE p_limit WHEN 20 THEN 20 ELSE 10 END;
$$;

CREATE FUNCTION public.archive_vote_state(p_session text, p_slug text, p_revision integer) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT jsonb_build_object('score', coalesce(sum(v.value),0),
        'signedIn', (p.user_id IS NOT NULL), 'verified', coalesce(public.editorial_verified(p.user_id),false),
        'vote', coalesce(max(v.value) FILTER (WHERE v.user_id = p.user_id),0))
    FROM public.archive_catalog c
    JOIN netlore_archive.archive_entry e ON e.slug = c.slug AND c.kind = 'iconic' AND e.current_revision_no = p_revision
    LEFT JOIN netlore_archive.archive_vote v ON (v.entry_id,v.revision_no) = (e.id,e.current_revision_no)
    LEFT JOIN LATERAL public.platform_context(p_session) p ON true
    WHERE c.slug = p_slug GROUP BY e.id,p.user_id;
$$;

CREATE FUNCTION public.cast_archive_vote(p_session text, p_slug text, p_revision integer, p_value integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF NOT public.editorial_verified(actor.user_id) THEN RETURN 'verification_required'; END IF;
    IF p_value IS NULL OR p_value NOT IN (-1,0,1) THEN RETURN 'invalid'; END IF;
    SELECT e.id INTO target FROM netlore_archive.archive_entry e JOIN public.archive_catalog c ON c.slug = e.slug
    WHERE c.slug = p_slug AND c.kind = 'iconic' AND e.state = 'published' AND e.current_revision_no = p_revision
    FOR SHARE OF e;
    IF NOT FOUND THEN RETURN 'conflict'; END IF;
    IF NOT public.editorial_limit(actor.user_id,'vote') THEN RETURN 'rate_limited'; END IF;
    IF p_value = 0 THEN
        DELETE FROM netlore_archive.archive_vote WHERE (entry_id,revision_no,user_id) = (target,p_revision,actor.user_id);
    ELSE
        INSERT INTO netlore_archive.archive_vote(entry_id,revision_no,user_id,value) VALUES (target,p_revision,actor.user_id,p_value)
        ON CONFLICT (entry_id,revision_no,user_id) DO UPDATE SET value = excluded.value;
    END IF;
    RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION netlore_archive.public_source(text), netlore_archive.ratio_document(uuid,integer,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.archive_review_detail(text,text,integer), public.publish_archive_counts(text,text,integer),
    public.list_notable_archive(integer), public.archive_vote_state(text,text,integer), public.cast_archive_vote(text,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_review_detail(text,text,integer), public.publish_archive_counts(text,text,integer),
    public.list_notable_archive(integer), public.archive_vote_state(text,text,integer), public.cast_archive_vote(text,text,integer,integer) TO netlore_runtime;
