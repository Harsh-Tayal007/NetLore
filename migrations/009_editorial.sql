ALTER TABLE public.resource_revision ADD COLUMN published_at timestamptz;
UPDATE public.resource_revision v SET published_at = v.created_at FROM public.resource r
WHERE r.id = v.resource_id AND v.revision_no = 1 AND EXISTS (
    SELECT 1 FROM public.audit_event a WHERE a.action = 'resource.seed' AND a.target_id = r.slug
);

CREATE TABLE public.resource_submission (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    proposer_id text NOT NULL REFERENCES public.app_user(id),
    target_resource_id uuid REFERENCES public.resource(id),
    base_revision_no integer,
    revert_revision_no integer,
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND payload @> '{"schemaVersion":1}' AND octet_length(payload::text) <= 65536),
    high_risk boolean NOT NULL DEFAULT false,
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','published','rejected')),
    assigned_reviewer_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    idempotency_key uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(proposer_id, idempotency_key),
    FOREIGN KEY (target_resource_id, base_revision_no) REFERENCES public.resource_revision(resource_id, revision_no),
    FOREIGN KEY (target_resource_id, revert_revision_no) REFERENCES public.resource_revision(resource_id, revision_no),
    CHECK ((target_resource_id IS NULL) = (base_revision_no IS NULL)),
    CHECK (revert_revision_no IS NULL OR (revert_revision_no < base_revision_no AND target_resource_id IS NOT NULL)),
    CHECK (assigned_reviewer_id IS DISTINCT FROM proposer_id)
);
CREATE INDEX resource_submission_queue_idx ON public.resource_submission(state, created_at DESC, id DESC);
CREATE INDEX resource_submission_target_idx ON public.resource_submission(target_resource_id);

CREATE TABLE public.resource_review (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id uuid NOT NULL REFERENCES public.resource_submission(id),
    reviewer_id text NOT NULL REFERENCES public.app_user(id),
    decision text NOT NULL CHECK (decision IN ('approve','reject')),
    reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(submission_id, reviewer_id)
);

CREATE FUNCTION public.editorial_no_self_review() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.resource_submission s WHERE s.id = NEW.submission_id AND s.proposer_id = NEW.reviewer_id) THEN
        RAISE EXCEPTION 'A proposer cannot review their submission' USING ERRCODE = '23514', CONSTRAINT = 'resource_review_no_self_review';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER resource_review_no_self_review BEFORE INSERT OR UPDATE OF submission_id, reviewer_id ON public.resource_review
FOR EACH ROW EXECUTE FUNCTION public.editorial_no_self_review();

CREATE TABLE public.resource_report (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    resource_id uuid NOT NULL REFERENCES public.resource(id),
    reporter_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    reason_code text NOT NULL CHECK (reason_code IN ('broken_link','incorrect_claim','unsafe','other')),
    details text NOT NULL CHECK (char_length(details) <= 1000),
    state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','resolved','dismissed')),
    reviewed_by text REFERENCES public.app_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz,
    CHECK ((state = 'open') = (reviewed_at IS NULL)),
    CHECK (reporter_id IS NULL OR reviewed_by IS DISTINCT FROM reporter_id)
);
CREATE INDEX resource_report_queue_idx ON public.resource_report(state, created_at DESC, id DESC);

CREATE TABLE public.resource_vote (
    resource_id uuid NOT NULL REFERENCES public.resource(id),
    user_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    value smallint NOT NULL CHECK (value IN (-1,1)),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(resource_id,user_id)
);
CREATE INDEX resource_vote_user_idx ON public.resource_vote(user_id);

CREATE TABLE public.editorial_rate_limit (
    user_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    scope text NOT NULL CHECK (scope IN ('submission','report','vote')),
    window_started_at timestamptz NOT NULL,
    attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 30),
    PRIMARY KEY(user_id,scope)
);

DO $$
DECLARE table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['resource_submission','resource_review','resource_report','resource_vote','editorial_rate_limit'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', table_name);
        EXECUTE format('CREATE POLICY editorial_service ON public.%I TO netlore_migrator USING (true) WITH CHECK (true)', table_name);
        EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, netlore_runtime', table_name);
    END LOOP;
END;
$$;

CREATE OR REPLACE VIEW public.directory_resource WITH (security_barrier = true) AS
    SELECT r.id, r.slug, r.canonical_url, r.host, r.title, r.description, r.search_text, r.current_revision_no AS revision
    FROM public.resource r JOIN public.resource_revision v ON v.resource_id = r.id AND v.revision_no = r.current_revision_no
    WHERE r.state = 'published' AND v.redacted_at IS NULL;

CREATE VIEW public.directory_score WITH (security_barrier = true) AS
    SELECT r.id AS resource_id, coalesce(sum(v.value),0)::integer AS score
    FROM public.directory_resource r LEFT JOIN public.resource_vote v ON v.resource_id = r.id GROUP BY r.id;
CREATE VIEW public.directory_history WITH (security_barrier = true) AS
    SELECT v.resource_id, v.revision_no, v.published_at, v.summary
    FROM public.resource_revision v JOIN public.directory_resource r ON r.id = v.resource_id
    WHERE v.published_at IS NOT NULL AND v.redacted_at IS NULL;
GRANT SELECT ON public.directory_score, public.directory_history TO netlore_runtime;

ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check;
ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK (
    (target_type = 'role' AND action IN ('owner.bootstrap','role.grant','role.revoke') AND value IN ('editor','moderator','admin','owner'))
    OR (target_type = 'flag' AND action = 'flag.set' AND value IN ('true','false'))
    OR (target_type = 'resource' AND action = 'resource.seed' AND value = 'local_seed' AND reason_code = 'local_operator')
    OR (target_type = 'resource' AND action = 'resource.publish' AND value IN ('approved','reverted') AND reason_code = 'staff_request')
    OR (target_type = 'submission' AND action = 'resource.review' AND value IN ('approve','reject') AND reason_code = 'staff_request')
    OR (target_type = 'report' AND action = 'resource.report_review' AND value IN ('resolved','dismissed') AND reason_code = 'staff_request')
);

CREATE FUNCTION public.editorial_limit(p_user text, p_scope text) RETURNS boolean LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
DECLARE now_at timestamptz := clock_timestamp();
DECLARE max_attempts integer := CASE p_scope WHEN 'vote' THEN 30 ELSE 5 END;
DECLARE expires_at timestamptz := now_at - CASE p_scope WHEN 'vote' THEN interval '1 minute' ELSE interval '1 hour' END;
BEGIN
    INSERT INTO public.editorial_rate_limit(user_id, scope, window_started_at, attempts) VALUES (p_user,p_scope,now_at,1)
    ON CONFLICT(user_id,scope) DO UPDATE SET
        attempts = CASE WHEN editorial_rate_limit.window_started_at <= expires_at THEN 1 ELSE editorial_rate_limit.attempts + 1 END,
        window_started_at = CASE WHEN editorial_rate_limit.window_started_at <= expires_at THEN now_at ELSE editorial_rate_limit.window_started_at END
    WHERE editorial_rate_limit.window_started_at <= expires_at OR editorial_rate_limit.attempts < max_attempts;
    RETURN FOUND;
END;
$$;

CREATE FUNCTION public.editorial_verified(p_user text) RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp AS $$
    SELECT EXISTS(SELECT 1 FROM public.auth_user WHERE id = p_user AND email_verified);
$$;

CREATE FUNCTION public.editorial_guard_vote() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM 1 FROM public.resource r JOIN public.directory_resource p ON p.id = r.id WHERE r.id = NEW.resource_id AND r.state = 'published' FOR SHARE OF r;
    IF NOT FOUND OR NOT public.editorial_verified(NEW.user_id) THEN
        RAISE EXCEPTION 'Vote requires a published resource and verified email' USING ERRCODE = '23514', CONSTRAINT = 'resource_vote_eligible';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER resource_vote_eligible BEFORE INSERT OR UPDATE ON public.resource_vote
FOR EACH ROW EXECUTE FUNCTION public.editorial_guard_vote();

CREATE FUNCTION public.editorial_public_action(p_session text, p_slug text, p_action text, p_value integer,
    p_reason text, p_details text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    SELECT r.id INTO target FROM public.resource r JOIN public.directory_resource p ON p.id = r.id WHERE r.slug = p_slug AND r.state = 'published' FOR SHARE OF r;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF p_action = 'vote' THEN
        IF NOT public.editorial_verified(actor.user_id) THEN RETURN 'verification_required'; END IF;
        IF p_value IS NULL OR p_value NOT IN (-1,0,1) THEN RETURN 'invalid'; END IF;
        IF NOT public.editorial_limit(actor.user_id, 'vote') THEN RETURN 'rate_limited'; END IF;
        IF p_value = 0 THEN DELETE FROM public.resource_vote WHERE user_id = actor.user_id AND resource_id = target;
        ELSE INSERT INTO public.resource_vote(resource_id,user_id,value) VALUES(target,actor.user_id,p_value)
            ON CONFLICT(resource_id,user_id) DO UPDATE SET value = excluded.value, updated_at = now();
        END IF;
    ELSIF p_action = 'report' THEN
        IF p_reason IS NULL OR p_reason NOT IN ('broken_link','incorrect_claim','unsafe','other') OR p_details IS NULL OR char_length(p_details) > 1000 THEN RETURN 'invalid'; END IF;
        IF NOT public.editorial_limit(actor.user_id, 'report') THEN RETURN 'rate_limited'; END IF;
        INSERT INTO public.resource_report(resource_id,reporter_id,reason_code,details) VALUES(target,actor.user_id,p_reason,p_details);
    ELSE RETURN 'invalid';
    END IF;
    RETURN 'ok';
END;
$$;

CREATE FUNCTION public.editorial_viewer(p_session text, p_slug text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
    SELECT jsonb_build_object('verified',public.editorial_verified(a.user_id), 'vote',coalesce(v.value,0),
        'canPropose',public.editorial_verified(a.user_id) OR coalesce(a.mfa_method = 'totp' AND a.staff_role IN ('owner','admin','editor','moderator'),false),
        'canManage', coalesce(a.mfa_method = 'totp' AND a.staff_role IN ('owner','admin','editor'),false))
    FROM public.platform_context(p_session) a LEFT JOIN public.directory_resource r ON r.slug = p_slug
    LEFT JOIN public.resource_vote v ON v.resource_id = r.id AND v.user_id = a.user_id;
$$;

CREATE FUNCTION public.editorial_valid_payload(p jsonb) RETURNS boolean LANGUAGE plpgsql STABLE
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF p IS NULL OR jsonb_typeof(p) <> 'object' OR NOT p @> '{"schemaVersion":1}' OR octet_length(p::text) > 65536
        OR jsonb_typeof(p->'categories') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'claims') IS DISTINCT FROM 'array'
        OR jsonb_typeof(p->'alternatives') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
    IF NOT (p->>'slug' ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(p->>'slug') <= 80
        AND octet_length(p->>'canonicalUrl') <= 2048 AND p->>'canonicalUrl' ~ '^https?://[^/@?#[:space:]]+(/|[?#]|$)'
        AND char_length(btrim(p->>'title')) BETWEEN 1 AND 140 AND char_length(btrim(p->>'description')) BETWEEN 1 AND 800
        AND jsonb_array_length(p->'categories') BETWEEN 1 AND 12 AND jsonb_array_length(p->'claims') BETWEEN 1 AND 16
        AND jsonb_array_length(p->'alternatives') <= 12) IS TRUE THEN RETURN false; END IF;
    RETURN (SELECT count(DISTINCT c.slug) = jsonb_array_length(p->'categories')
            FROM jsonb_array_elements_text(p->'categories') s(slug) JOIN public.category c USING(slug))
        AND (SELECT count(DISTINCT r.slug) = jsonb_array_length(p->'alternatives')
             FROM jsonb_array_elements(p->'alternatives') a JOIN public.directory_resource r ON r.slug = (a->>'slug')
             WHERE r.slug <> p->>'slug' AND char_length(btrim(a->>'reason')) BETWEEN 1 AND 300)
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p->'claims') c WHERE NOT (
            char_length(btrim(c->>'type')) BETWEEN 1 AND 60 AND char_length(btrim(c->>'value')) BETWEEN 1 AND 500
            AND octet_length(c->>'evidenceUrl') <= 2048 AND c->>'evidenceUrl' ~ '^https?://[^/@?#[:space:]]+(/|[?#]|$)'
            AND (c->>'observedAt') ~ '^\d{4}-\d{2}-\d{2}$' AND pg_input_is_valid(c->>'observedAt','date')
            AND (c->>'status') IN ('documented','uncertain','disputed')) IS TRUE);
END;
$$;

CREATE FUNCTION public.editorial_submit(p_session text, p_target uuid, p_base integer, p_key uuid, p_payload jsonb,
    p_revert integer DEFAULT NULL) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE resource_row record;
DECLARE previous public.resource_submission%ROWTYPE;
DECLARE snapshot jsonb := p_payload;
DECLARE risky boolean := false;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF p_revert IS NOT NULL THEN
        IF actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    ELSIF NOT public.editorial_verified(actor.user_id) AND NOT coalesce(actor.mfa_method = 'totp' AND actor.staff_role <> 'member',false) THEN
        RETURN 'verification_required';
    END IF;
    IF p_key IS NULL OR (p_target IS NULL) <> (p_base IS NULL) OR (p_revert IS NOT NULL AND (p_base IS NULL OR p_revert >= p_base)) THEN RETURN 'invalid'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('netlore-submission:' || actor.user_id,0));
    SELECT * INTO previous FROM public.resource_submission WHERE proposer_id = actor.user_id AND idempotency_key = p_key;
    IF FOUND THEN
        IF previous.target_resource_id IS NOT DISTINCT FROM p_target AND previous.base_revision_no IS NOT DISTINCT FROM p_base
          AND previous.revert_revision_no IS NOT DISTINCT FROM p_revert AND (p_revert IS NOT NULL OR previous.payload = snapshot) THEN RETURN 'ok'; END IF;
        RETURN 'conflict';
    END IF;
    IF p_target IS NOT NULL THEN
        SELECT r.slug, r.current_revision_no, r.canonical_url INTO resource_row FROM public.resource r
            JOIN public.directory_resource d ON d.id = r.id WHERE r.id = p_target FOR SHARE OF r;
        IF NOT FOUND THEN RETURN 'not_found'; END IF;
        IF resource_row.current_revision_no IS DISTINCT FROM p_base THEN RETURN 'conflict'; END IF;
        IF p_revert IS NOT NULL THEN
            SELECT editorial_snapshot INTO snapshot FROM public.resource_revision
                WHERE resource_id = p_target AND revision_no = p_revert AND published_at IS NOT NULL AND redacted_at IS NULL;
            IF NOT FOUND THEN RETURN 'not_found'; END IF;
        END IF;
        IF (snapshot->>'slug') IS DISTINCT FROM resource_row.slug THEN RETURN 'invalid'; END IF;
        risky := p_revert IS NOT NULL OR resource_row.canonical_url IS DISTINCT FROM snapshot->>'canonicalUrl';
    END IF;
    IF NOT public.editorial_valid_payload(snapshot) THEN RETURN 'invalid'; END IF;
    IF EXISTS (SELECT 1 FROM public.resource r WHERE r.id IS DISTINCT FROM p_target
        AND (r.slug = snapshot->>'slug' OR r.canonical_url = snapshot->>'canonicalUrl')) THEN RETURN 'conflict'; END IF;
    IF NOT public.editorial_limit(actor.user_id, 'submission') THEN RETURN 'rate_limited'; END IF;
    INSERT INTO public.resource_submission(proposer_id,target_resource_id,base_revision_no,revert_revision_no,payload,high_risk,idempotency_key)
        VALUES (actor.user_id,p_target,p_base,p_revert,snapshot,risky,p_key);
    RETURN 'ok';
END;
$$;

CREATE FUNCTION public.editorial_review(p_session text, p_id uuid, p_base integer, p_decision text, p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE proposal public.resource_submission%ROWTYPE;
DECLARE target public.resource%ROWTYPE;
DECLARE published_id uuid;
DECLARE next_revision integer;
DECLARE snapshot jsonb;
DECLARE request_id uuid := gen_random_uuid();
DECLARE stamp timestamptz := clock_timestamp();
DECLARE approvals integer;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    IF p_decision IS NULL OR p_decision NOT IN ('claim','release','approve','reject') THEN RETURN 'invalid'; END IF;
    IF p_decision IN ('approve','reject') AND (p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500) THEN RETURN 'invalid'; END IF;
    IF p_decision = 'approve' THEN PERFORM pg_advisory_xact_lock(1432678297, 243908); END IF;
    SELECT * INTO proposal FROM public.resource_submission s WHERE s.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF proposal.proposer_id = actor.user_id THEN RETURN 'self_review'; END IF;
    IF proposal.state <> 'pending' OR p_base IS DISTINCT FROM proposal.base_revision_no THEN RETURN 'conflict'; END IF;
    IF proposal.assigned_reviewer_id IS NOT NULL AND proposal.assigned_reviewer_id <> actor.user_id THEN RETURN 'assigned'; END IF;
    IF EXISTS (SELECT 1 FROM public.resource_review rv WHERE rv.submission_id = p_id AND rv.reviewer_id = actor.user_id) THEN RETURN 'already_reviewed'; END IF;

    IF p_decision IN ('claim','release') THEN
        UPDATE public.resource_submission SET assigned_reviewer_id = CASE WHEN p_decision = 'claim' THEN actor.user_id ELSE NULL END,
            updated_at = stamp WHERE id = p_id;
        RETURN 'ok';
    END IF;

    snapshot := proposal.payload;
    IF p_decision = 'approve' THEN
        IF proposal.target_resource_id IS NOT NULL THEN
            SELECT * INTO target FROM public.resource r WHERE r.id = proposal.target_resource_id FOR UPDATE;
            IF NOT FOUND OR target.current_revision_no IS DISTINCT FROM proposal.base_revision_no OR NOT EXISTS
                (SELECT 1 FROM public.directory_resource d WHERE d.id = target.id) THEN RETURN 'conflict'; END IF;
            IF proposal.revert_revision_no IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.resource_revision v
                WHERE v.resource_id = target.id AND v.revision_no = proposal.revert_revision_no AND v.redacted_at IS NULL
                  AND v.published_at IS NOT NULL AND v.editorial_snapshot = snapshot) THEN RETURN 'conflict'; END IF;
        END IF;
        IF NOT public.editorial_valid_payload(snapshot) THEN RETURN 'conflict'; END IF;
        IF EXISTS (SELECT 1 FROM public.resource r WHERE r.id IS DISTINCT FROM proposal.target_resource_id
            AND (r.slug = snapshot->>'slug' OR r.canonical_url = snapshot->>'canonicalUrl')) THEN RETURN 'conflict'; END IF;
    END IF;

    INSERT INTO public.resource_review(submission_id,reviewer_id,decision,reason) VALUES(p_id,actor.user_id,p_decision,btrim(p_reason));
    INSERT INTO public.audit_event(actor_id, action, target_type, target_id, value, request_id, reason_code)
        VALUES(actor.user_id,'resource.review','submission',p_id::text,p_decision,request_id,'staff_request');

    IF p_decision = 'reject' THEN
        UPDATE public.resource_submission SET state = 'rejected', assigned_reviewer_id = NULL, updated_at = stamp WHERE id = p_id;
        RETURN 'ok';
    END IF;
    SELECT count(*) INTO approvals FROM public.resource_review WHERE submission_id = p_id AND decision = 'approve';
    IF proposal.high_risk AND approvals < 2 THEN
        UPDATE public.resource_submission SET assigned_reviewer_id = NULL, updated_at = stamp WHERE id = p_id;
        RETURN 'second_required';
    END IF;

    published_id := coalesce(proposal.target_resource_id, gen_random_uuid());
    IF proposal.target_resource_id IS NULL THEN
        INSERT INTO public.resource(id,slug,canonical_url,host,created_by) VALUES (published_id,snapshot->>'slug',snapshot->>'canonicalUrl',
            substring(snapshot->>'canonicalUrl' FROM '^https?://([^/:?#]+)'),proposal.proposer_id);
    END IF;
    SELECT coalesce(max(v.revision_no),0)+1 INTO next_revision FROM public.resource_revision v WHERE v.resource_id = published_id;
    INSERT INTO public.resource_revision(resource_id, revision_no, author_id, editorial_snapshot, summary, published_at)
        VALUES(published_id,next_revision,proposal.proposer_id,snapshot,
            CASE WHEN proposal.revert_revision_no IS NULL THEN 'Reviewed proposal' ELSE 'Reverted to revision ' || proposal.revert_revision_no END,stamp);
    DELETE FROM public.resource_category c WHERE c.resource_id = published_id;
    INSERT INTO public.resource_category(resource_id,category_id)
        SELECT published_id,c.id FROM jsonb_array_elements_text(snapshot->'categories') s(slug) JOIN public.category c USING(slug);
    INSERT INTO public.resource_claim(resource_id,revision_no,claim_type,value,evidence_url,observed_at,verification_state)
        SELECT published_id,next_revision,c->>'type',c->>'value',c->>'evidenceUrl',(c->>'observedAt')::date,c->>'status'
        FROM jsonb_array_elements(snapshot->'claims') c;
    INSERT INTO public.resource_alternative(resource_id,revision_no,alternative_id,reason)
        SELECT published_id,next_revision,r.id,a->>'reason' FROM jsonb_array_elements(snapshot->'alternatives') a
        JOIN public.directory_resource r ON r.slug = (a->>'slug');
    UPDATE public.resource SET state = 'published', current_revision_no = next_revision, title = snapshot->>'title',
        description = snapshot->>'description', canonical_url = snapshot->>'canonicalUrl',
        host = substring(snapshot->>'canonicalUrl' FROM '^https?://([^/:?#]+)'), updated_at = stamp WHERE id = published_id;
    UPDATE public.resource_submission SET state = 'published', assigned_reviewer_id = NULL, updated_at = stamp WHERE id = p_id;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
        VALUES(actor.user_id,'resource.publish','resource',snapshot->>'slug',
            CASE WHEN proposal.revert_revision_no IS NULL THEN 'approved' ELSE 'reverted' END,request_id,'staff_request');
    RETURN 'published';
END;
$$;

CREATE FUNCTION public.editorial_report_review(p_session text, p_id uuid, p_outcome text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE report public.resource_report%ROWTYPE;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','moderator') THEN RETURN 'denied'; END IF;
    IF p_outcome IS NULL OR p_outcome NOT IN ('resolved','dismissed') THEN RETURN 'invalid'; END IF;
    SELECT * INTO report FROM public.resource_report WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF report.reporter_id = actor.user_id THEN RETURN 'self_review'; END IF;
    IF report.state <> 'open' THEN RETURN 'conflict'; END IF;
    UPDATE public.resource_report SET state = p_outcome, reviewed_at = clock_timestamp(), reviewed_by = actor.user_id WHERE id = p_id;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
        VALUES(actor.user_id,'resource.report_review','report',p_id::text,p_outcome,gen_random_uuid(),'staff_request');
    RETURN 'ok';
END;
$$;

CREATE FUNCTION public.editorial_queue(p_session text, p_kind text, p_state text, p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' THEN RETURN NULL; END IF;
    IF p_kind = 'reviews' AND actor.staff_role IN ('owner','admin','editor') THEN
        RETURN coalesce((SELECT jsonb_agg(to_jsonb(row_data) ORDER BY row_data."createdAt" DESC,row_data.id DESC) FROM (
            SELECT s.id,s.payload->>'title' AS title,s.state,s.high_risk AS "highRisk",s.created_at AS "createdAt",
                (SELECT count(*)::integer FROM public.resource_review v WHERE v.submission_id=s.id AND v.decision='approve') AS approvals
            FROM public.resource_submission s WHERE s.state=p_state AND (p_after IS NULL OR (s.created_at,s.id) < (
                SELECT a.created_at,a.id FROM public.resource_submission a WHERE a.id=p_after AND a.state=p_state))
            ORDER BY s.created_at DESC,s.id DESC LIMIT 26) row_data),'[]'::jsonb);
    END IF;
    IF p_kind = 'reports' AND actor.staff_role IN ('owner','admin','moderator') THEN
        RETURN coalesce((SELECT jsonb_agg(to_jsonb(row_data) ORDER BY row_data."createdAt" DESC,row_data.id DESC) FROM (
            SELECT e.id,r.title,r.slug,e.reason_code AS reason,e.details,e.state,e.created_at AS "createdAt",
                (e.reporter_id IS DISTINCT FROM actor.user_id AND e.state='open') AS "canReview"
            FROM public.resource_report e JOIN public.resource r ON r.id=e.resource_id WHERE e.state=p_state
                AND (p_after IS NULL OR (e.created_at,e.id) < (
                    SELECT a.created_at,a.id FROM public.resource_report a WHERE a.id=p_after AND a.state=p_state))
            ORDER BY e.created_at DESC,e.id DESC LIMIT 26) row_data),'[]'::jsonb);
    END IF;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.editorial_review_detail(p_session text, p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN NULL; END IF;
    RETURN (SELECT jsonb_build_object('id',s.id,'state',s.state,'payload',s.payload,'baseRevision',s.base_revision_no,
        'currentRevision',r.current_revision_no,'revertRevision',s.revert_revision_no,'highRisk',s.high_risk,
        'base',v.editorial_snapshot,'proposer',u.handle,
        'canReview',(s.proposer_id <> actor.user_id AND s.state='pending' AND (s.assigned_reviewer_id IS NULL OR s.assigned_reviewer_id=actor.user_id)
            AND NOT EXISTS(SELECT 1 FROM public.resource_review x WHERE x.submission_id=s.id AND x.reviewer_id=actor.user_id)),
        'assigned',s.assigned_reviewer_id IS NOT NULL,'assignedToMe',coalesce(s.assigned_reviewer_id=actor.user_id,false),
        'decisions',coalesce((SELECT jsonb_agg(jsonb_build_object('decision',x.decision,'reason',x.reason,'at',x.created_at,
            'reviewer',p.handle) ORDER BY x.created_at,x.id) FROM public.resource_review x JOIN public.app_user p ON p.id=x.reviewer_id
            WHERE x.submission_id=s.id),'[]'::jsonb))
        FROM public.resource_submission s JOIN public.app_user u ON u.id=s.proposer_id
        LEFT JOIN public.resource r ON r.id=s.target_resource_id
        LEFT JOIN public.resource_revision v ON v.resource_id=r.id AND v.revision_no=s.base_revision_no WHERE s.id=p_id);
END;
$$;

REVOKE ALL ON FUNCTION public.editorial_no_self_review(), public.editorial_limit(text,text), public.editorial_verified(text),
    public.editorial_guard_vote(), public.editorial_valid_payload(jsonb), public.editorial_public_action(text,text,text,integer,text,text),
    public.editorial_viewer(text,text), public.editorial_submit(text,uuid,integer,uuid,jsonb,integer),
    public.editorial_review(text,uuid,integer,text,text), public.editorial_report_review(text,uuid,text),
    public.editorial_queue(text,text,text,uuid), public.editorial_review_detail(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.editorial_public_action(text,text,text,integer,text,text), public.editorial_viewer(text,text),
    public.editorial_submit(text,uuid,integer,uuid,jsonb,integer), public.editorial_review(text,uuid,integer,text,text),
    public.editorial_report_review(text,uuid,text), public.editorial_queue(text,text,text,uuid), public.editorial_review_detail(text,uuid)
    TO netlore_runtime;
