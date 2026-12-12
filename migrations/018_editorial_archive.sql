CREATE SCHEMA netlore_archive;
REVOKE ALL ON SCHEMA netlore_archive FROM PUBLIC, netlore_runtime;

CREATE TABLE netlore_archive.archive_entry (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (length(slug) <= 80 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    kind text NOT NULL CHECK (kind IN ('trend','meme','ratio','iconic','thread')),
    state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','hidden')),
    current_revision_no integer,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK ((state = 'draft') = (current_revision_no IS NULL))
);

CREATE TABLE netlore_archive.archive_revision (
    entry_id uuid NOT NULL REFERENCES netlore_archive.archive_entry(id),
    revision_no integer NOT NULL CHECK (revision_no > 0),
    base_revision_no integer,
    request_id uuid NOT NULL UNIQUE,
    author_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    reviewer_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 140),
    summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 1200),
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','published','rejected')),
    decided_at timestamptz,
    PRIMARY KEY (entry_id, revision_no),
    FOREIGN KEY (entry_id, base_revision_no) REFERENCES netlore_archive.archive_revision(entry_id, revision_no),
    CHECK (base_revision_no < revision_no),
    CHECK (author_id <> reviewer_id),
    CHECK ((state = 'pending') = (decided_at IS NULL))
);

ALTER TABLE netlore_archive.archive_entry ADD CONSTRAINT archive_current_revision
    FOREIGN KEY (id, current_revision_no) REFERENCES netlore_archive.archive_revision(entry_id, revision_no);

CREATE TABLE netlore_archive.archive_evidence (
    entry_id uuid NOT NULL,
    revision_no integer NOT NULL,
    evidence_no integer NOT NULL CHECK (evidence_no BETWEEN 1 AND 8),
    source_url text NOT NULL CHECK (octet_length(source_url) <= 2048
        AND source_url ~ '^https?://[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z][a-z0-9-]*([/?#]|$)'
        AND source_url !~ '[[:space:][:cntrl:]\\]'),
    context text NOT NULL CHECK (length(btrim(context)) BETWEEN 1 AND 500),
    observed_at date CHECK (observed_at BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
    availability text NOT NULL CHECK (availability IN ('unknown','available','removed')),
    PRIMARY KEY (entry_id, revision_no, evidence_no),
    FOREIGN KEY (entry_id, revision_no) REFERENCES netlore_archive.archive_revision(entry_id, revision_no)
);

CREATE TABLE netlore_archive.archive_event (
    entry_id uuid NOT NULL,
    revision_no integer NOT NULL,
    event_no integer NOT NULL CHECK (event_no BETWEEN 1 AND 12),
    precision text NOT NULL CHECK (precision IN ('unknown','year','month','day')),
    occurred_at date,
    detail text NOT NULL CHECK (length(btrim(detail)) BETWEEN 1 AND 500),
    evidence_no integer,
    PRIMARY KEY (entry_id, revision_no, event_no),
    FOREIGN KEY (entry_id, revision_no) REFERENCES netlore_archive.archive_revision(entry_id, revision_no),
    FOREIGN KEY (entry_id, revision_no, evidence_no) REFERENCES netlore_archive.archive_evidence(entry_id, revision_no, evidence_no),
    CHECK (CASE precision
        WHEN 'unknown' THEN occurred_at IS NULL
        WHEN 'year' THEN occurred_at IS NOT NULL AND extract(month FROM occurred_at) = 1 AND extract(day FROM occurred_at) = 1
        WHEN 'month' THEN occurred_at IS NOT NULL AND extract(day FROM occurred_at) = 1
        ELSE occurred_at IS NOT NULL END),
    CHECK (occurred_at BETWEEN DATE '0001-01-01' AND DATE '9999-12-31')
);

CREATE TABLE netlore_archive.origin_claim (
    entry_id uuid NOT NULL,
    revision_no integer NOT NULL,
    status text NOT NULL CHECK (status IN ('confirmed','probable','earliest_documented','disputed','unknown')),
    justification text NOT NULL CHECK (length(justification) <= 500),
    evidence_no integer,
    PRIMARY KEY (entry_id, revision_no),
    FOREIGN KEY (entry_id, revision_no) REFERENCES netlore_archive.archive_revision(entry_id, revision_no),
    FOREIGN KEY (entry_id, revision_no, evidence_no) REFERENCES netlore_archive.archive_evidence(entry_id, revision_no, evidence_no),
    CHECK (status = 'unknown' OR (evidence_no IS NOT NULL AND length(btrim(justification)) > 0))
);

CREATE FUNCTION netlore_archive.document(p_entry uuid, p_revision integer) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT jsonb_build_object(
        'title', r.title, 'summary', r.summary,
        'sources', (SELECT coalesce(jsonb_agg(jsonb_build_object('url', s.source_url, 'context', s.context,
            'observed', s.observed_at, 'availability', s.availability) ORDER BY s.evidence_no), '[]')
            FROM netlore_archive.archive_evidence s WHERE (s.entry_id,s.revision_no) = (r.entry_id,r.revision_no)),
        'events', (SELECT coalesce(jsonb_agg(jsonb_build_object('precision', e.precision, 'date',
            CASE e.precision WHEN 'day' THEN to_char(e.occurred_at, 'YYYY-MM-DD')
                WHEN 'month' THEN to_char(e.occurred_at, 'YYYY-MM') WHEN 'year' THEN to_char(e.occurred_at, 'YYYY') END,
            'detail', e.detail, 'source', e.evidence_no) ORDER BY e.occurred_at NULLS LAST, e.event_no), '[]')
            FROM netlore_archive.archive_event e WHERE (e.entry_id,e.revision_no) = (r.entry_id,r.revision_no)),
        'origin', (SELECT jsonb_build_object('status', o.status, 'justification', o.justification, 'source', o.evidence_no)
            FROM netlore_archive.origin_claim o WHERE (o.entry_id,o.revision_no) = (r.entry_id,r.revision_no))
    ) FROM netlore_archive.archive_revision r WHERE (r.entry_id,r.revision_no) = (p_entry,p_revision);
$$;

CREATE VIEW public.archive_catalog WITH (security_barrier = true) AS
    SELECT e.slug, e.kind, r.title, r.summary
    FROM netlore_archive.archive_entry e
    JOIN netlore_archive.archive_revision r ON (r.entry_id,r.revision_no) = (e.id,e.current_revision_no)
    WHERE e.state = 'published' AND r.state = 'published';

CREATE FUNCTION public.read_archive(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT jsonb_build_object('slug', e.slug, 'kind', e.kind, 'revision', e.current_revision_no,
        'document', netlore_archive.document(e.id,e.current_revision_no))
    FROM netlore_archive.archive_entry e JOIN public.archive_catalog c ON c.slug = e.slug WHERE c.slug = p_slug;
$$;

CREATE FUNCTION public.archive_staff(p_session text, p_slug text, p_after text, p_revision integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN NULL; END IF;
    IF p_slug IS NULL THEN
        RETURN (SELECT coalesce(jsonb_agg(to_jsonb(item) ORDER BY item.slug), '[]') FROM (
            SELECT e.slug, e.kind, e.state, r.title
            FROM netlore_archive.archive_entry e
            CROSS JOIN LATERAL (SELECT v.title FROM netlore_archive.archive_revision v WHERE v.entry_id = e.id
                ORDER BY v.revision_no DESC LIMIT 1) r
            WHERE p_after IS NULL OR e.slug > p_after ORDER BY e.slug LIMIT 26
        ) item);
    END IF;
    RETURN (SELECT jsonb_build_object('slug', e.slug, 'kind', e.kind, 'state', e.state, 'current', e.current_revision_no,
        'revisions', (SELECT jsonb_agg(to_jsonb(v) ORDER BY v.number DESC) FROM (
            SELECT r.revision_no AS number, r.state, r.title FROM netlore_archive.archive_revision r
            WHERE r.entry_id = e.id ORDER BY r.revision_no DESC LIMIT 25
        ) v),
        'selected', (SELECT jsonb_build_object('number', r.revision_no, 'base', r.base_revision_no, 'state', r.state,
            'canReview', r.author_id IS NOT NULL AND r.author_id <> actor.user_id,
            'document', netlore_archive.document(r.entry_id,r.revision_no))
            FROM netlore_archive.archive_revision r WHERE r.entry_id = e.id
                AND (p_revision IS NULL OR r.revision_no = p_revision) ORDER BY r.revision_no DESC LIMIT 1))
        FROM netlore_archive.archive_entry e WHERE e.slug = p_slug);
END;
$$;

CREATE FUNCTION public.propose_archive(p_session text, p_slug text, p_kind text, p_new boolean,
    p_base integer, p_request uuid, p jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target netlore_archive.archive_entry%ROWTYPE;
DECLARE next_revision integer;
DECLARE created uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    IF p_new IS NULL OR (p_new AND p_base IS NOT NULL) OR p_request IS NULL OR p IS NULL OR octet_length(p::text) > 36000
        OR jsonb_typeof(p->'sources') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'events') IS DISTINCT FROM 'array'
        OR jsonb_typeof(p->'origin') IS DISTINCT FROM 'object' THEN RETURN 'invalid'; END IF;
    IF jsonb_array_length(p->'sources') > 8 OR jsonb_array_length(p->'events') > 12 THEN RETURN 'invalid'; END IF;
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
    RETURN 'saved';
EXCEPTION WHEN integrity_constraint_violation OR data_exception THEN RETURN 'invalid';
END;
$$;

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
    OR (target_type = 'archive' AND action IN ('archive.publish','archive.reject','archive.hide')
        AND value ~ '^[1-9][0-9]{0,9}$' AND reason_code = 'staff_request')
);

CREATE FUNCTION public.decide_archive(p_session text, p_slug text, p_revision integer, p_decision text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target netlore_archive.archive_entry%ROWTYPE;
DECLARE proposed netlore_archive.archive_revision%ROWTYPE;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    IF p_decision IS NULL OR p_decision NOT IN ('publish','reject','hide') THEN RETURN 'invalid'; END IF;
    IF p_decision = 'hide' AND actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    IF actor.verified_at IS NULL OR actor.verified_at <= clock_timestamp() - interval '5 minutes' THEN RETURN 'stale'; END IF;
    SELECT * INTO target FROM netlore_archive.archive_entry e WHERE e.slug = p_slug FOR UPDATE;
    IF NOT FOUND OR target.state = 'hidden' THEN RETURN 'conflict'; END IF;
    IF p_decision = 'hide' THEN
        IF target.state <> 'published' OR p_revision IS DISTINCT FROM target.current_revision_no THEN RETURN 'conflict'; END IF;
        UPDATE netlore_archive.archive_entry SET state = 'hidden', updated_at = clock_timestamp() WHERE id = target.id;
    ELSE
        SELECT * INTO proposed FROM netlore_archive.archive_revision r WHERE (r.entry_id,r.revision_no) = (target.id,p_revision);
        IF NOT FOUND OR proposed.state <> 'pending' THEN RETURN 'conflict'; END IF;
        IF proposed.author_id IS NULL OR proposed.author_id = actor.user_id THEN RETURN 'self_review'; END IF;
        IF p_decision = 'publish' AND proposed.base_revision_no IS DISTINCT FROM target.current_revision_no THEN RETURN 'conflict'; END IF;
        UPDATE netlore_archive.archive_revision SET state = CASE WHEN p_decision = 'publish' THEN 'published' ELSE 'rejected' END,
            reviewer_id = actor.user_id, decided_at = clock_timestamp() WHERE (entry_id,revision_no) = (target.id,p_revision);
        IF p_decision = 'publish' THEN
            UPDATE netlore_archive.archive_entry SET state = 'published', current_revision_no = p_revision, updated_at = clock_timestamp() WHERE id = target.id;
        END IF;
    END IF;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
    VALUES (actor.user_id,'archive.' || p_decision,'archive',target.id::text,p_revision::text,gen_random_uuid(),'staff_request');
    RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.read_archive(text), public.archive_staff(text,text,text,integer),
    public.propose_archive(text,text,text,boolean,integer,uuid,jsonb), public.decide_archive(text,text,integer,text) FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA netlore_archive FROM PUBLIC;
GRANT SELECT ON public.archive_catalog TO netlore_runtime;
GRANT EXECUTE ON FUNCTION public.read_archive(text), public.archive_staff(text,text,text,integer),
    public.propose_archive(text,text,text,boolean,integer,uuid,jsonb), public.decide_archive(text,text,integer,text) TO netlore_runtime;
