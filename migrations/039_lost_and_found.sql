CREATE SCHEMA netlore_lost;
REVOKE ALL ON SCHEMA netlore_lost FROM PUBLIC,netlore_runtime;

CREATE FUNCTION netlore_lost.public_url(p_url text,p_https boolean) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
    SELECT p_url IS NULL OR (octet_length(p_url)<=2048
        AND p_url ~ '^https?://([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]+(/[^[:space:][:cntrl:]?#\\]*)?$'
        AND p_url !~ '^https?://[^/]+\.(local|internal|test|invalid|example|localhost|onion|home\.arpa)(/|$)'
        AND (NOT p_https OR starts_with(p_url,'https://')));
$$;

CREATE TABLE netlore_lost.request (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    kind text NOT NULL CHECK (kind IN ('website','post','service','relocation')),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 3 AND 120 AND title !~ '[[:cntrl:]]'),
    description text NOT NULL CHECK (length(btrim(description)) BETWEEN 12 AND 1600),
    original_url text CHECK (netlore_lost.public_url(original_url,false)),
    evidence_url text CHECK (netlore_lost.public_url(evidence_url,true)),
    approximate text CHECK (approximate ~ '^[0-9]{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?$' AND left(approximate,4)<>'0000'),
    tags text[] NOT NULL CHECK (cardinality(tags)<=8 AND array_position(tags,NULL) IS NULL AND octet_length(array_to_string(tags,','))<=1024),
    archive_id uuid REFERENCES netlore_archive.archive_entry(id),
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','rejected','withdrawn','searching','possible_match','found','unresolved','closed')),
    version integer NOT NULL DEFAULT 1 CHECK (version>0),
    active_lead uuid,
    review_note text CHECK (length(btrim(review_note)) BETWEEN 1 AND 600),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    published_at timestamptz,
    CHECK (num_nonnulls(original_url,evidence_url,archive_id)>0),
    CHECK (state NOT IN ('found','possible_match') OR active_lead IS NOT NULL),
    CHECK (state IN ('pending','rejected','withdrawn') OR published_at IS NOT NULL)
);
CREATE UNIQUE INDEX lost_request_url_unique ON netlore_lost.request ((regexp_replace(original_url,'/$','')))
    WHERE original_url IS NOT NULL AND state NOT IN ('rejected','withdrawn');
CREATE UNIQUE INDEX lost_request_title_unique ON netlore_lost.request (kind,(regexp_replace(lower(normalize(btrim(title),NFC)),'[[:space:]]+',' ','g')))
    WHERE original_url IS NULL AND state NOT IN ('rejected','withdrawn');
CREATE INDEX lost_request_visible ON netlore_lost.request (id DESC) WHERE published_at IS NOT NULL AND state<>'withdrawn';
CREATE INDEX lost_request_author ON netlore_lost.request (author_id,id DESC);
CREATE INDEX lost_request_archive ON netlore_lost.request (archive_id,id DESC);

CREATE TABLE netlore_lost.lead (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id uuid NOT NULL REFERENCES netlore_lost.request(id),
    author_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    evidence_url text NOT NULL CHECK (netlore_lost.public_url(evidence_url,true)),
    detail text NOT NULL CHECK (length(btrim(detail)) BETWEEN 12 AND 1200),
    snapshot_url text CHECK (netlore_lost.public_url(snapshot_url,true)),
    resource_id uuid REFERENCES public.resource(id),
    archive_id uuid REFERENCES netlore_archive.archive_entry(id),
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','rejected')),
    review_note text CHECK (length(btrim(review_note)) BETWEEN 1 AND 600),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE(request_id,id),
    UNIQUE(request_id,evidence_url)
);
ALTER TABLE netlore_lost.request ADD FOREIGN KEY (id,active_lead) REFERENCES netlore_lost.lead(request_id,id);
CREATE INDEX lost_lead_pending ON netlore_lost.lead (request_id,created_at,id) WHERE state='pending';

CREATE VIEW public.lost_catalog WITH (security_barrier=true) AS
    SELECT q.id,q.kind,q.title,q.description,q.original_url,q.evidence_url,q.approximate,q.tags,q.published_at,
        a.slug AS archive_slug, a.title AS archive_title, a2.slug AS recovered_archive, a2.title AS recovered_archive_title,
        r.slug AS resource_slug,r.title AS resource_title,h.state AS resource_health,
        CASE WHEN q.state IN ('found','possible_match') AND l.snapshot_url IS NULL AND r.id IS NULL AND a2.slug IS NULL
             AND num_nonnulls(l.resource_id,l.archive_id)>0 THEN 'unresolved' ELSE q.state END AS status,
        q.review_note,l.evidence_url AS lead_evidence,l.detail AS lead_detail,l.snapshot_url
    FROM netlore_lost.request q
    LEFT JOIN netlore_lost.lead l ON l.id=q.active_lead AND l.request_id=q.id AND l.state='accepted'
    LEFT JOIN netlore_archive.archive_entry e ON e.id=q.archive_id LEFT JOIN public.archive_catalog a ON a.slug=e.slug
    LEFT JOIN netlore_archive.archive_entry e2 ON e2.id=l.archive_id LEFT JOIN public.archive_catalog a2 ON a2.slug=e2.slug
    LEFT JOIN public.directory_resource r ON r.id=l.resource_id
    LEFT JOIN public.directory_health h ON (h.resource_id,h.revision)=(r.id,r.revision)
    WHERE q.published_at IS NOT NULL AND q.state IN ('searching','possible_match','found','unresolved','closed');
GRANT SELECT ON public.lost_catalog TO netlore_runtime;

DO $$
DECLARE prior text;
BEGIN
    SELECT substring(pg_get_constraintdef(oid) FROM 7) INTO STRICT prior FROM pg_constraint
        WHERE conrelid='public.audit_event'::regclass AND conname='audit_event_target_action_check';
    ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check;
    EXECUTE 'ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK (' || prior ||
        ' OR (target_type=''lost'' AND action=''lost.review'' AND reason_code=''staff_request'' AND value IN
            (''publish'',''reject'',''withdraw'',''possible_match'',''found'',''unresolved'',''closed'',''reopen'',''reject_lead'')))';
END $$;

CREATE FUNCTION public.submit_lost_request(p_session text,p_kind text,p_title text,p_description text,
    p_url text,p_evidence text,p_approximate text,p_tags text[],p_archive text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE linked_archive uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF actor.staff_role='member' AND NOT public.editorial_verified(actor.user_id) THEN RETURN 'verification_required'; END IF;
    IF NOT public.editorial_limit(actor.user_id,'submission') THEN RETURN 'rate_limited'; END IF;
    IF p_archive IS NOT NULL THEN
        SELECT e.id INTO linked_archive FROM netlore_archive.archive_entry e JOIN public.archive_catalog a ON a.slug=e.slug WHERE a.slug=p_archive;
        IF NOT FOUND THEN RETURN 'invalid'; END IF;
    END IF;
    BEGIN
        IF p_approximate IS NOT NULL THEN
            PERFORM (CASE length(p_approximate) WHEN 4 THEN p_approximate||'-01-01' WHEN 7 THEN p_approximate||'-01' ELSE p_approximate END)::date;
        END IF;
        INSERT INTO netlore_lost.request(author_id,kind,title,description,original_url,evidence_url,approximate,tags,archive_id)
        VALUES(actor.user_id,p_kind,btrim(p_title),btrim(p_description),p_url,p_evidence,p_approximate,p_tags,linked_archive);
    EXCEPTION WHEN unique_violation THEN RETURN 'duplicate';
      WHEN check_violation OR not_null_violation OR foreign_key_violation OR datetime_field_overflow OR invalid_datetime_format THEN RETURN 'invalid';
    END;
    RETURN 'ok';
END $$;

CREATE FUNCTION public.submit_lost_lead(p_session text,p_request uuid,p_evidence text,p_detail text,
    p_snapshot text,p_resource text,p_archive text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE linked_resource uuid;
DECLARE linked_archive uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF actor.staff_role='member' AND NOT public.editorial_verified(actor.user_id) THEN RETURN 'verification_required'; END IF;
    IF NOT public.editorial_limit(actor.user_id,'suggestion') THEN RETURN 'rate_limited'; END IF;
    PERFORM 1 FROM netlore_lost.request WHERE id=p_request AND state IN ('searching','possible_match','unresolved') FOR UPDATE;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF p_resource IS NOT NULL THEN
        SELECT id INTO linked_resource FROM public.directory_resource WHERE slug=p_resource;
        IF NOT FOUND THEN RETURN 'invalid'; END IF;
    END IF;
    IF p_archive IS NOT NULL THEN
        SELECT e.id INTO linked_archive FROM netlore_archive.archive_entry e JOIN public.archive_catalog a ON a.slug=e.slug WHERE a.slug=p_archive;
        IF NOT FOUND THEN RETURN 'invalid'; END IF;
    END IF;
    IF (SELECT count(*) FROM netlore_lost.lead WHERE request_id=p_request AND state='pending')>=20 THEN RETURN 'queue_full'; END IF;
    BEGIN
        INSERT INTO netlore_lost.lead(request_id,author_id,evidence_url,detail,snapshot_url,resource_id,archive_id)
        VALUES(p_request,actor.user_id,p_evidence,btrim(p_detail),p_snapshot,linked_resource,linked_archive);
    EXCEPTION WHEN unique_violation THEN RETURN 'duplicate';
      WHEN check_violation OR not_null_violation OR foreign_key_violation THEN RETURN 'invalid';
    END;
    RETURN 'ok';
END $$;

CREATE FUNCTION public.review_lost_request(p_session text,p_request uuid,p_version integer,p_action text,p_lead uuid,p_note text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE item netlore_lost.request%ROWTYPE;
DECLARE lead netlore_lost.lead%ROWTYPE;
DECLARE next_state text;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('admin','owner') THEN RETURN 'denied'; END IF;
    IF NOT (length(btrim(p_note)) BETWEEN 1 AND 600) IS TRUE THEN RETURN 'invalid'; END IF;
    SELECT * INTO item FROM netlore_lost.request WHERE id=p_request FOR UPDATE;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF item.author_id=actor.user_id THEN RETURN 'self_review'; END IF;
    IF item.version IS DISTINCT FROM p_version THEN RETURN 'conflict'; END IF;

    IF p_action IN ('possible_match','found','reject_lead') THEN
        IF item.state NOT IN ('searching','possible_match','unresolved') THEN RETURN 'conflict'; END IF;
        SELECT * INTO lead FROM netlore_lost.lead WHERE id=p_lead AND request_id=p_request
            AND (state='pending' OR (p_action='found' AND item.state='possible_match' AND id=item.active_lead AND state='accepted')) FOR UPDATE;
        IF NOT FOUND THEN RETURN 'conflict'; END IF;
        IF lead.author_id=actor.user_id THEN RETURN 'self_review'; END IF;
        IF p_action='reject_lead' THEN
            UPDATE netlore_lost.lead SET state='rejected',review_note=btrim(p_note) WHERE id=p_lead;
        ELSE
            IF (lead.resource_id IS NOT NULL AND NOT EXISTS (SELECT FROM public.directory_resource WHERE id=lead.resource_id)) OR
               (lead.archive_id IS NOT NULL AND NOT EXISTS (SELECT FROM netlore_archive.archive_entry e JOIN public.archive_catalog a ON a.slug=e.slug WHERE e.id=lead.archive_id))
            THEN RETURN 'conflict'; END IF;
            IF p_action='found' AND num_nonnulls(lead.resource_id,lead.archive_id,lead.snapshot_url)=0 THEN RETURN 'invalid'; END IF;
            UPDATE netlore_lost.lead SET state='accepted',review_note=btrim(p_note) WHERE id=p_lead;
            next_state:=p_action;
        END IF;
    ELSE
        IF p_lead IS NOT NULL THEN RETURN 'invalid'; END IF;
        next_state:=CASE
            WHEN p_action='publish' AND item.state='pending' THEN 'searching'
            WHEN p_action='reject' AND item.state='pending' THEN 'rejected'
            WHEN p_action='withdraw' AND item.published_at IS NOT NULL AND item.state<>'withdrawn' THEN 'withdrawn'
            WHEN p_action='unresolved' AND item.state IN ('searching','possible_match','found') THEN 'unresolved'
            WHEN p_action='closed' AND item.state IN ('searching','possible_match','found','unresolved') THEN 'closed'
            WHEN p_action='reopen' AND item.state IN ('found','unresolved','closed') THEN 'searching'
        END;
        IF next_state IS NULL THEN RETURN 'conflict'; END IF;
        IF p_action='publish' AND item.original_url IS NULL AND item.evidence_url IS NULL AND NOT EXISTS (
            SELECT FROM netlore_archive.archive_entry e JOIN public.archive_catalog a ON a.slug=e.slug WHERE e.id=item.archive_id
        ) THEN RETURN 'conflict'; END IF;
    END IF;
    IF next_state IS NOT NULL THEN
        UPDATE netlore_lost.request SET state=next_state,version=version+1,review_note=btrim(p_note),
            active_lead=CASE WHEN p_action IN ('possible_match','found') THEN lead.id WHEN p_action='closed' THEN item.active_lead END,
            published_at=CASE WHEN p_action='publish' THEN clock_timestamp() ELSE published_at END WHERE id=p_request;
    END IF;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
        VALUES(actor.user_id,'lost.review','lost',p_request::text,p_action,gen_random_uuid(),'staff_request');
    RETURN 'ok';
END $$;

CREATE FUNCTION public.read_lost_queue(p_session text,p_after uuid,p_pending boolean)
RETURNS TABLE(id uuid,title text,kind text,state text,pending_leads bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT q.id,q.title,q.kind,q.state,(SELECT count(*) FROM netlore_lost.lead l WHERE l.request_id=q.id AND l.state='pending')
    FROM netlore_lost.request q
    WHERE EXISTS (SELECT FROM public.platform_context(p_session) WHERE staff_role IN ('owner','admin'))
      AND (p_after IS NULL OR q.id<p_after)
      AND (NOT p_pending OR q.state='pending' OR (q.state IN ('searching','possible_match','unresolved')
            AND EXISTS (SELECT FROM netlore_lost.lead l WHERE l.request_id=q.id AND l.state='pending')))
    ORDER BY q.id DESC LIMIT 21;
$$;

CREATE FUNCTION public.read_lost_review(p_session text,p_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT (to_jsonb(q)-'author_id'-'archive_id') || jsonb_build_object(
        'own',q.author_id IS NOT DISTINCT FROM actor.user_id,'archive_slug',e.slug,
        'leads',coalesce((SELECT jsonb_agg(to_jsonb(l)-'author_id'-'resource_id'-'archive_id' || jsonb_build_object(
            'own',l.author_id IS NOT DISTINCT FROM actor.user_id,'resource_slug',r.slug,'archive_slug',a.slug) ORDER BY l.created_at,l.id)
            FROM (SELECT * FROM netlore_lost.lead WHERE request_id=q.id AND (state='pending' OR (q.state='possible_match' AND id=q.active_lead))
                ORDER BY (state='accepted') DESC,created_at,id LIMIT 21) l
            LEFT JOIN public.directory_resource r ON r.id=l.resource_id
            LEFT JOIN netlore_archive.archive_entry a ON a.id=l.archive_id),'[]'),
        'history',coalesce((SELECT jsonb_agg(jsonb_build_object('action',value,'at',occurred_at) ORDER BY occurred_at DESC,id DESC)
            FROM (SELECT * FROM public.audit_event WHERE target_type='lost' AND target_id=q.id::text ORDER BY occurred_at DESC,id DESC LIMIT 16) events),'[]'))
    FROM public.platform_context(p_session) actor CROSS JOIN netlore_lost.request q
    LEFT JOIN netlore_archive.archive_entry e ON e.id=q.archive_id
    WHERE actor.staff_role IN ('owner','admin') AND q.id=p_id;
$$;

CREATE FUNCTION public.read_own_lost_requests(p_session text)
RETURNS TABLE(id uuid,title text,kind text,state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT q.id,q.title,q.kind,q.state FROM public.platform_context(p_session) a
    JOIN netlore_lost.request q ON q.author_id=a.user_id ORDER BY q.created_at DESC,q.id DESC LIMIT 20;
$$;

REVOKE ALL ON FUNCTION public.submit_lost_request(text,text,text,text,text,text,text,text[],text),
    public.submit_lost_lead(text,uuid,text,text,text,text,text),public.review_lost_request(text,uuid,integer,text,uuid,text),
    public.read_lost_queue(text,uuid,boolean),public.read_lost_review(text,uuid),public.read_own_lost_requests(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_lost_request(text,text,text,text,text,text,text,text[],text),
    public.submit_lost_lead(text,uuid,text,text,text,text,text),public.review_lost_request(text,uuid,integer,text,uuid,text),
    public.read_lost_queue(text,uuid,boolean),public.read_lost_review(text,uuid),public.read_own_lost_requests(text) TO netlore_runtime;
