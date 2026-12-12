CREATE TABLE public.resource_credit (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    resource_id uuid NOT NULL,
    revision_no integer NOT NULL,
    user_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    credit_type text NOT NULL CHECK (credit_type IN ('submission','review')),
    awarded_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz,
    FOREIGN KEY (resource_id,revision_no) REFERENCES public.resource_revision(resource_id,revision_no),
    CHECK (revoked_at IS NULL OR revoked_at >= awarded_at)
);
CREATE UNIQUE INDEX resource_credit_active_idx ON public.resource_credit(resource_id,revision_no,user_id,credit_type) WHERE revoked_at IS NULL;
CREATE INDEX resource_credit_user_idx ON public.resource_credit(user_id,awarded_at DESC);

CREATE TABLE public.contributor_application (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    motivation text NOT NULL CHECK (char_length(btrim(motivation)) BETWEEN 1 AND 1200),
    expertise text NOT NULL CHECK (char_length(btrim(expertise)) BETWEEN 1 AND 600),
    sample_urls text[] NOT NULL CHECK (cardinality(sample_urls) <= 3 AND array_position(sample_urls,NULL) IS NULL),
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','declined')),
    reviewer_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    private_reason text CHECK (char_length(btrim(private_reason)) BETWEEN 1 AND 500),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (reviewer_id IS DISTINCT FROM user_id),
    CHECK ((state = 'pending') = (reviewed_at IS NULL AND private_reason IS NULL))
);
CREATE UNIQUE INDEX contributor_application_pending_idx ON public.contributor_application(user_id) WHERE state='pending';
CREATE INDEX contributor_application_queue_idx ON public.contributor_application(state,created_at DESC,id DESC);

CREATE TABLE public.contributor_invite (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    invited_by text REFERENCES public.app_user(id) ON DELETE SET NULL,
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','revoked','expired')),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (invited_by IS DISTINCT FROM user_id AND expires_at > created_at)
);
CREATE UNIQUE INDEX contributor_invite_pending_idx ON public.contributor_invite(user_id) WHERE state='pending';
CREATE INDEX contributor_invite_user_idx ON public.contributor_invite(user_id,created_at DESC);
CREATE INDEX contributor_invite_queue_idx ON public.contributor_invite(created_at DESC,id DESC);

CREATE TABLE public.suggestion (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 140),
    body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','reviewed')),
    staff_response text CHECK (char_length(btrim(staff_response)) BETWEEN 1 AND 1000),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((state='pending') = (staff_response IS NULL))
);
CREATE INDEX suggestion_author_idx ON public.suggestion(author_id,created_at DESC,id DESC);
CREATE INDEX suggestion_queue_idx ON public.suggestion(state,created_at DESC,id DESC);

DO $$
DECLARE table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['resource_credit','contributor_application','contributor_invite','suggestion'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', table_name);
        EXECUTE format('CREATE POLICY contributor_service ON public.%I TO netlore_migrator USING (true) WITH CHECK (true)', table_name);
        EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, netlore_runtime', table_name);
    END LOOP;
END;
$$;

ALTER TABLE public.feature_flag DROP CONSTRAINT feature_flag_key_check;
ALTER TABLE public.feature_flag ADD CONSTRAINT feature_flag_key_check CHECK (key IN ('local_registration','contributor_applications'));
INSERT INTO public.feature_flag(key,enabled) VALUES('contributor_applications',false);

ALTER TABLE public.editorial_rate_limit DROP CONSTRAINT editorial_rate_limit_scope_check;
ALTER TABLE public.editorial_rate_limit ADD CONSTRAINT editorial_rate_limit_scope_check
    CHECK (scope IN ('submission','report','vote','application','suggestion'));

CREATE POLICY app_user_contributor_profile ON public.app_user FOR UPDATE TO netlore_migrator
    USING (id = nullif(current_setting('app.user_id',true),''))
    WITH CHECK (id = nullif(current_setting('app.user_id',true),''));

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
);

CREATE FUNCTION public.award_contributor_credits(p_submission uuid, p_resource uuid, p_revision integer, p_awarded timestamptz)
RETURNS void LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
    INSERT INTO public.resource_credit(resource_id,revision_no,user_id,credit_type,awarded_at)
    SELECT p_resource,p_revision,s.proposer_id,'submission',p_awarded FROM public.resource_submission s WHERE s.id=p_submission
    UNION ALL
    SELECT p_resource,p_revision,r.reviewer_id,'review',p_awarded FROM public.resource_review r
        WHERE r.submission_id=p_submission AND r.decision='approve';
$$;

CREATE FUNCTION public.credit_published_submission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE published record;
BEGIN
    SELECT r.id,r.current_revision_no INTO published FROM public.resource r JOIN public.resource_revision v
      ON v.resource_id=r.id AND v.revision_no=r.current_revision_no
    WHERE r.slug=NEW.payload->>'slug' AND r.state='published' AND v.editorial_snapshot=NEW.payload
      AND v.author_id=NEW.proposer_id AND v.published_at=NEW.updated_at;
    IF NOT FOUND THEN RAISE EXCEPTION 'Accepted contribution requires a matching publication'; END IF;
    PERFORM public.award_contributor_credits(NEW.id,published.id,published.current_revision_no,NEW.updated_at);
    RETURN NEW;
END;
$$;
CREATE TRIGGER credit_published_submission AFTER UPDATE OF state ON public.resource_submission
FOR EACH ROW WHEN (NEW.state='published' AND OLD.state<>'published') EXECUTE FUNCTION public.credit_published_submission();

-- The editorial transaction used the same timestamp for its published revision and accepted submission.
DO $$
DECLARE accepted record;
BEGIN
    FOR accepted IN SELECT s.id AS submission_id,v.resource_id,v.revision_no,v.published_at
        FROM public.resource_submission s JOIN public.resource r ON r.slug=s.payload->>'slug'
        JOIN public.resource_revision v ON v.resource_id=r.id AND v.published_at=s.updated_at
          AND v.author_id=s.proposer_id AND v.editorial_snapshot=s.payload
        WHERE s.state='published'
    LOOP
        PERFORM public.award_contributor_credits(accepted.submission_id,accepted.resource_id,accepted.revision_no,accepted.published_at);
    END LOOP;
END;
$$;

CREATE VIEW public.contributor_profile WITH (security_barrier=true) AS
    SELECT handle,display_name,bio FROM public.app_user WHERE visibility='public';
CREATE VIEW public.contributor_credit WITH (security_barrier=true) AS
    SELECT c.resource_id,c.revision_no,c.credit_type,c.awarded_at,u.handle,u.display_name,r.slug,r.title
    FROM public.resource_credit c JOIN public.app_user u ON u.id=c.user_id AND u.visibility='public'
    JOIN public.directory_resource r ON r.id=c.resource_id JOIN public.directory_history h
      ON h.resource_id=c.resource_id AND h.revision_no=c.revision_no
    WHERE c.revoked_at IS NULL;
GRANT SELECT ON public.contributor_profile,public.contributor_credit TO netlore_runtime;

CREATE FUNCTION public.contributor_audit(p_user text,p_action text,p_kind text,p_target text,p_value text)
RETURNS void LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
    VALUES(p_user,p_action,p_kind,p_target,p_value,gen_random_uuid(),'staff_request');
$$;

CREATE FUNCTION public.issue_contributor_invite(p_actor text,p_user text) RETURNS text LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
DECLARE invite_id uuid;
BEGIN
    IF p_user = p_actor THEN RETURN 'self_review'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('netlore-contributor:' || p_user,0));
    IF EXISTS (SELECT 1 FROM public.role_assignment WHERE user_id=p_user AND role<>'member') THEN RETURN 'already_staff'; END IF;
    UPDATE public.contributor_invite SET state='expired',updated_at=now()
        WHERE user_id=p_user AND state='pending' AND expires_at<=clock_timestamp();
    INSERT INTO public.contributor_invite(user_id,invited_by) VALUES(p_user,p_actor)
    ON CONFLICT(user_id) WHERE state='pending' DO NOTHING RETURNING id INTO invite_id;
    IF NOT FOUND THEN RETURN 'unchanged'; END IF;
    PERFORM public.contributor_audit(p_actor,'contributor.invite','invite',invite_id::text,'created');
    RETURN 'ok';
END;
$$;

CREATE FUNCTION public.contributor_member(p_session text,p_action text,p_id uuid,p jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE links text[];
DECLARE invitation public.contributor_invite%ROWTYPE;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF p_action='profile' THEN
        IF NOT (p->>'visibility' IN ('public','private') AND char_length(p->>'bio')<=500) IS TRUE THEN RETURN 'invalid'; END IF;
        PERFORM set_config('app.user_id',actor.user_id,true);
        UPDATE public.app_user SET visibility=p->>'visibility',bio=nullif(btrim(p->>'bio'),''),updated_at=now() WHERE id=actor.user_id;
        IF NOT FOUND THEN RETURN 'denied'; END IF;
    ELSIF p_action='accept' THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('netlore-contributor:' || actor.user_id,0));
        SELECT * INTO invitation FROM public.contributor_invite i WHERE i.id=p_id AND i.user_id=actor.user_id FOR UPDATE;
        IF NOT FOUND THEN RETURN 'not_found'; END IF;
        IF invitation.state='accepted' THEN RETURN 'unchanged'; END IF;
        IF invitation.state<>'pending' OR invitation.expires_at<=clock_timestamp() THEN RETURN 'conflict'; END IF;
        IF EXISTS (SELECT 1 FROM public.role_assignment WHERE user_id=actor.user_id AND role<>'member') THEN RETURN 'already_staff'; END IF;
        INSERT INTO public.role_assignment(user_id,role) VALUES(actor.user_id,'editor') ON CONFLICT DO NOTHING;
        UPDATE public.contributor_invite SET state='accepted',updated_at=now() WHERE id=p_id;
        PERFORM public.contributor_audit(actor.user_id,'contributor.invite','invite',p_id::text,'accepted');
    ELSIF p_action='apply' THEN
        PERFORM 1 FROM public.feature_flag WHERE key='contributor_applications' AND enabled FOR SHARE;
        IF NOT FOUND THEN RETURN 'closed'; END IF;
        IF actor.staff_role<>'member' THEN RETURN 'already_staff'; END IF;
        IF NOT (char_length(btrim(p->>'motivation')) BETWEEN 1 AND 1200 AND char_length(btrim(p->>'expertise')) BETWEEN 1 AND 600
            AND jsonb_typeof(p->'links')='array') IS TRUE THEN RETURN 'invalid'; END IF;
        links := ARRAY(SELECT jsonb_array_elements_text(p->'links'));
        IF cardinality(links)>3 OR EXISTS(SELECT 1 FROM unnest(links) u(url) WHERE url IS NULL OR octet_length(url)>2048
           OR url !~ '^https?://[^/@?#[:space:]]+(/|[?#]|$)') THEN RETURN 'invalid'; END IF;
        IF NOT public.editorial_limit(actor.user_id,'application') THEN RETURN 'rate_limited'; END IF;
        INSERT INTO public.contributor_application(user_id,motivation,expertise,sample_urls)
        VALUES(actor.user_id,btrim(p->>'motivation'),btrim(p->>'expertise'),links)
        ON CONFLICT(user_id) WHERE state='pending' DO NOTHING;
        IF NOT FOUND THEN RETURN 'unchanged'; END IF;
    ELSIF p_action='suggest' THEN
        IF NOT (char_length(btrim(p->>'title')) BETWEEN 1 AND 140 AND char_length(btrim(p->>'body')) BETWEEN 1 AND 2000) IS TRUE THEN RETURN 'invalid'; END IF;
        IF NOT public.editorial_limit(actor.user_id,'suggestion') THEN RETURN 'rate_limited'; END IF;
        INSERT INTO public.suggestion(author_id,title,body) VALUES(actor.user_id,btrim(p->>'title'),btrim(p->>'body'));
    ELSE RETURN 'invalid'; END IF;
    RETURN 'ok';
END;
$$;

CREATE FUNCTION public.contributor_staff(p_session text,p_action text,p_id uuid,p jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE applicant public.contributor_application%ROWTYPE;
DECLARE target text;
DECLARE decision text;
DECLARE result text;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' THEN RETURN 'denied'; END IF;
    IF p_action='respond' AND actor.staff_role IN ('owner','admin','moderator') THEN
        IF NOT (char_length(btrim(p->>'response')) BETWEEN 1 AND 1000) IS TRUE THEN RETURN 'invalid'; END IF;
        UPDATE public.suggestion SET state='reviewed',staff_response=btrim(p->>'response')
            WHERE id=p_id AND state='pending' AND author_id IS DISTINCT FROM actor.user_id;
        IF NOT FOUND THEN RETURN 'conflict'; END IF;
        PERFORM public.contributor_audit(actor.user_id,'contributor.suggestion','suggestion',p_id::text,'reviewed');
        RETURN 'ok';
    END IF;

    IF actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    IF actor.verified_at IS NULL OR actor.verified_at <= clock_timestamp() - interval '5 minutes' THEN RETURN 'stale'; END IF;
    IF p_action='flag' THEN
        IF actor.staff_role <> 'owner' THEN RETURN 'denied'; END IF;
        IF NOT (p->>'enabled' IN ('true','false')) IS TRUE THEN RETURN 'invalid'; END IF;
        UPDATE public.feature_flag SET enabled=(p->>'enabled')::boolean,updated_by=actor.user_id,updated_at=now()
            WHERE key='contributor_applications' AND enabled IS DISTINCT FROM (p->>'enabled')::boolean;
        IF NOT FOUND THEN RETURN 'unchanged'; END IF;
        PERFORM public.contributor_audit(actor.user_id,'flag.set','flag','contributor_applications',p->>'enabled');
    ELSIF p_action='invite' THEN
        SELECT id INTO target FROM public.app_user WHERE lower(handle)=lower(p->>'handle');
        IF NOT FOUND THEN RETURN 'not_found'; END IF;
        RETURN public.issue_contributor_invite(actor.user_id,target);
    ELSIF p_action='revoke_invite' THEN
        UPDATE public.contributor_invite SET state='revoked',updated_at=now()
            WHERE id=p_id AND state='pending' AND expires_at>clock_timestamp();
        IF NOT FOUND THEN RETURN 'conflict'; END IF;
        PERFORM public.contributor_audit(actor.user_id,'contributor.invite','invite',p_id::text,'revoked');
    ELSIF p_action='application' THEN
        decision := p->>'decision';
        IF NOT (decision IN ('approved','declined') AND char_length(btrim(p->>'reason')) BETWEEN 1 AND 500) IS TRUE THEN RETURN 'invalid'; END IF;
        SELECT * INTO applicant FROM public.contributor_application WHERE id=p_id FOR UPDATE;
        IF NOT FOUND THEN RETURN 'not_found'; END IF;
        IF applicant.user_id=actor.user_id THEN RETURN 'self_review'; END IF;
        IF applicant.state<>'pending' THEN RETURN 'conflict'; END IF;
        IF decision='approved' THEN
            result := public.issue_contributor_invite(actor.user_id,applicant.user_id);
            IF result NOT IN ('ok','unchanged','already_staff') THEN RETURN result; END IF;
        END IF;
        UPDATE public.contributor_application SET state=decision,reviewer_id=actor.user_id,reviewed_at=now(),private_reason=btrim(p->>'reason') WHERE id=p_id;
        PERFORM public.contributor_audit(actor.user_id,'contributor.application','application',p_id::text,decision);
    ELSIF p_action='revoke_credit' THEN
        UPDATE public.resource_credit SET revoked_at=clock_timestamp() WHERE id=p_id AND revoked_at IS NULL;
        IF NOT FOUND THEN RETURN 'conflict'; END IF;
        PERFORM public.contributor_audit(actor.user_id,'contributor.credit','credit',p_id::text,'revoked');
    ELSE RETURN 'denied'; END IF;
    RETURN 'ok';
END;
$$;

CREATE FUNCTION public.contributor_private(p_session text,p_kind text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF p_kind='account' THEN
        RETURN jsonb_build_object('bio',(SELECT bio FROM public.app_user WHERE id=actor.user_id),
            'invites',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i."expiresAt") FROM (
                SELECT id,expires_at AS "expiresAt" FROM public.contributor_invite
                WHERE user_id=actor.user_id AND state='pending' AND expires_at>clock_timestamp() ORDER BY expires_at LIMIT 25) i),'[]'::jsonb),
            'application',(SELECT state FROM public.contributor_application WHERE user_id=actor.user_id ORDER BY created_at DESC,id DESC LIMIT 1));
    ELSIF p_kind='suggestions' THEN
        RETURN coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s."createdAt" DESC,s.id DESC) FROM (
            SELECT id,title,body,state,staff_response AS response,created_at AS "createdAt" FROM public.suggestion
            WHERE author_id=actor.user_id ORDER BY created_at DESC,id DESC LIMIT 25) s),'[]'::jsonb);
    END IF;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.contributor_queue(p_session text,p_kind text,p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' THEN RETURN NULL; END IF;
    IF p_kind='suggestions' AND actor.staff_role IN ('owner','admin','moderator') THEN
        RETURN coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s."createdAt" DESC,s.id DESC) FROM (
            SELECT id,title,body,created_at AS "createdAt",author_id IS DISTINCT FROM actor.user_id AS "canReview" FROM public.suggestion
            WHERE state='pending' AND (p_after IS NULL OR (created_at,id)<(SELECT created_at,id FROM public.suggestion WHERE id=p_after))
            ORDER BY created_at DESC,id DESC LIMIT 26) s),'[]'::jsonb);
    END IF;
    IF actor.staff_role NOT IN ('owner','admin') THEN RETURN NULL; END IF;
    IF p_kind='applications' THEN
        RETURN coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a."createdAt" DESC,a.id DESC) FROM (
            SELECT e.id,u.handle,e.motivation,e.expertise,e.sample_urls AS links,e.created_at AS "createdAt",e.user_id<>actor.user_id AS "canReview"
            FROM public.contributor_application e JOIN public.app_user u ON u.id=e.user_id WHERE e.state='pending'
                AND (p_after IS NULL OR (e.created_at,e.id)<(SELECT created_at,id FROM public.contributor_application WHERE id=p_after))
            ORDER BY e.created_at DESC,e.id DESC LIMIT 26) a),'[]'::jsonb);
    ELSIF p_kind='invites' THEN
        RETURN coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i."createdAt" DESC,i.id DESC) FROM (
            SELECT e.id,u.handle,CASE WHEN e.state='pending' AND e.expires_at<=clock_timestamp() THEN 'expired' ELSE e.state END AS state,
                e.created_at AS "createdAt",e.expires_at AS "expiresAt" FROM public.contributor_invite e JOIN public.app_user u ON u.id=e.user_id
            WHERE p_after IS NULL OR (e.created_at,e.id)<(SELECT created_at,id FROM public.contributor_invite WHERE id=p_after)
            ORDER BY e.created_at DESC,e.id DESC LIMIT 26) i),'[]'::jsonb);
    ELSIF p_kind='credits' THEN
        RETURN coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c."awardedAt" DESC,c.id DESC) FROM (
            SELECT e.id,u.handle,r.title,r.slug,e.revision_no AS revision,e.credit_type AS type,e.awarded_at AS "awardedAt"
            FROM public.resource_credit e JOIN public.directory_resource r ON r.id=e.resource_id
            JOIN public.directory_history h ON h.resource_id=e.resource_id AND h.revision_no=e.revision_no
            LEFT JOIN public.app_user u ON u.id=e.user_id WHERE e.revoked_at IS NULL
                AND (p_after IS NULL OR (e.awarded_at,e.id)<(SELECT awarded_at,id FROM public.resource_credit WHERE id=p_after))
            ORDER BY e.awarded_at DESC,e.id DESC LIMIT 26) c),'[]'::jsonb);
    END IF;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.award_contributor_credits(uuid,uuid,integer,timestamptz),public.credit_published_submission(),
    public.contributor_audit(text,text,text,text,text),public.issue_contributor_invite(text,text),
    public.contributor_member(text,text,uuid,jsonb),public.contributor_staff(text,text,uuid,jsonb),
    public.contributor_private(text,text),public.contributor_queue(text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.contributor_member(text,text,uuid,jsonb),public.contributor_staff(text,text,uuid,jsonb),
    public.contributor_private(text,text),public.contributor_queue(text,text,uuid) TO netlore_runtime;
