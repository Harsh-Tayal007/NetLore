CREATE TABLE public.auth_request_budget (
    bucket text PRIMARY KEY CHECK (bucket ~ '^[a-f0-9]{64}$'),
    expires_at timestamptz NOT NULL,
    attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 120)
);
CREATE INDEX auth_request_budget_expiry_idx ON public.auth_request_budget(expires_at);

CREATE FUNCTION public.consume_auth_budget(p_bucket text,p_limit integer,p_seconds integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE stamp timestamptz := clock_timestamp();
BEGIN
    IF p_bucket IS NULL OR p_bucket !~ '^[a-f0-9]{64}$' OR NOT (p_limit BETWEEN 1 AND 120 AND p_seconds BETWEEN 30 AND 3600) IS TRUE THEN RETURN false; END IF;
    DELETE FROM public.auth_request_budget WHERE bucket IN (
        SELECT bucket FROM public.auth_request_budget WHERE expires_at < stamp - interval '1 day' ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
    );
    INSERT INTO public.auth_request_budget(bucket,expires_at,attempts) VALUES(p_bucket,stamp+make_interval(secs=>p_seconds),1)
    ON CONFLICT(bucket) DO UPDATE SET
        expires_at=CASE WHEN auth_request_budget.expires_at<=stamp THEN stamp+make_interval(secs=>p_seconds) ELSE auth_request_budget.expires_at END,
        attempts=CASE WHEN auth_request_budget.expires_at<=stamp THEN 1 ELSE auth_request_budget.attempts+1 END
    WHERE auth_request_budget.expires_at<=stamp OR auth_request_budget.attempts<p_limit;
    RETURN FOUND;
END;
$$;

CREATE TABLE public.rights_request (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    resource_id uuid NOT NULL REFERENCES public.resource(id),
    previous_id uuid REFERENCES public.rights_request(id),
    kind text NOT NULL CHECK (kind IN ('takedown','appeal')),
    details text NOT NULL CHECK (char_length(btrim(details)) BETWEEN 1 AND 2000),
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','declined')),
    effect text CHECK (effect IN ('hidden','restored','none')),
    affected_revision integer,
    reviewer_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    reason text CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
    created_at timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz,
    FOREIGN KEY(resource_id,affected_revision) REFERENCES public.resource_revision(resource_id,revision_no),
    CHECK ((kind='appeal')=(previous_id IS NOT NULL)),
    CHECK (user_id IS NULL OR reviewer_id IS DISTINCT FROM user_id),
    CHECK ((state='pending' AND reason IS NULL AND reviewed_at IS NULL AND effect IS NULL) OR
           (state<>'pending' AND reason IS NOT NULL AND reviewed_at IS NOT NULL AND effect IS NOT NULL)),
    UNIQUE(previous_id)
);
CREATE INDEX rights_request_queue_idx ON public.rights_request(state,created_at DESC,id DESC);
CREATE INDEX rights_request_owner_idx ON public.rights_request(user_id,created_at DESC,id DESC);
CREATE UNIQUE INDEX rights_request_one_pending_idx ON public.rights_request(user_id,resource_id) WHERE kind='takedown' AND state='pending';

CREATE TABLE public.account_deletion (
    user_id text PRIMARY KEY CHECK (char_length(user_id) BETWEEN 1 AND 255),
    deleted_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rights_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rights_request FORCE ROW LEVEL SECURITY;
CREATE POLICY rights_service ON public.rights_request TO netlore_migrator USING (true) WITH CHECK (true);
REVOKE ALL ON public.rights_request,public.account_deletion,public.auth_request_budget FROM PUBLIC,netlore_runtime;
ALTER TABLE public.editorial_rate_limit DROP CONSTRAINT editorial_rate_limit_scope_check;
ALTER TABLE public.editorial_rate_limit ADD CONSTRAINT editorial_rate_limit_scope_check
    CHECK (scope IN ('submission','report','vote','application','suggestion','rights'));

ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check, DROP CONSTRAINT audit_event_reason_code_check;
ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_reason_code_check CHECK (reason_code IN ('local_operator','staff_request','account_request'));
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
);

CREATE FUNCTION public.submit_rights_request(p_session text,p_slug text,p_previous uuid,p_details text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF NOT (char_length(btrim(p_details)) BETWEEN 1 AND 2000) IS TRUE THEN RETURN 'invalid'; END IF;
    IF p_previous IS NULL THEN
        SELECT id INTO target FROM public.directory_resource WHERE slug=p_slug;
    ELSE
        SELECT q.resource_id INTO target FROM public.rights_request q JOIN public.resource r ON r.id=q.resource_id
          LEFT JOIN public.resource_revision v ON v.resource_id=q.resource_id AND v.revision_no=q.affected_revision
        WHERE q.id=p_previous AND q.kind='takedown' AND ((q.state='declined' AND q.user_id=actor.user_id) OR
            (q.state='accepted' AND (r.created_by=actor.user_id OR v.author_id=actor.user_id)));
    END IF;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF NOT public.editorial_limit(actor.user_id,'rights') THEN RETURN 'rate_limited'; END IF;
    INSERT INTO public.rights_request(user_id,resource_id,previous_id,kind,details)
      VALUES(actor.user_id,target,p_previous,CASE WHEN p_previous IS NULL THEN 'takedown' ELSE 'appeal' END,btrim(p_details))
      ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RETURN 'conflict'; END IF;
    RETURN 'ok';
END;
$$;

CREATE FUNCTION public.review_rights_request(p_session text,p_id uuid,p_decision text,p_reason text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE item public.rights_request%ROWTYPE;
DECLARE prev public.rights_request%ROWTYPE;
DECLARE target public.resource%ROWTYPE;
DECLARE change text := 'none';
DECLARE revision integer;
DECLARE stamp timestamptz := clock_timestamp();
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin') OR actor.mfa_method IS DISTINCT FROM 'totp' THEN RETURN 'denied'; END IF;
    IF actor.verified_at IS NULL OR actor.verified_at <= stamp - interval '5 minutes' THEN RETURN 'stale'; END IF;
    IF NOT (p_decision IN ('accept','decline') AND char_length(btrim(p_reason)) BETWEEN 1 AND 500) IS TRUE THEN RETURN 'invalid'; END IF;
    PERFORM pg_advisory_xact_lock(1432678297,243908);
    SELECT * INTO item FROM public.rights_request WHERE id=p_id FOR UPDATE;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF item.user_id=actor.user_id THEN RETURN 'self_review'; END IF;
    IF item.state<>'pending' THEN RETURN 'conflict'; END IF;
    IF item.kind='appeal' THEN
        SELECT * INTO prev FROM public.rights_request WHERE id=item.previous_id;
        IF prev.reviewer_id=actor.user_id THEN RETURN 'self_review'; END IF;
    END IF;
    IF p_decision='accept' THEN
        SELECT * INTO target FROM public.resource WHERE id=item.resource_id FOR UPDATE;
        IF NOT FOUND THEN RETURN 'not_found'; END IF;
        revision := target.current_revision_no;
        IF item.kind='appeal' AND prev.effect='hidden' THEN
            IF target.state<>'unpublished' OR revision IS DISTINCT FROM prev.affected_revision OR NOT EXISTS (
                SELECT 1 FROM public.resource_revision v WHERE v.resource_id=target.id AND v.revision_no=revision AND v.redacted_at IS NULL
            ) OR EXISTS (SELECT 1 FROM public.rights_request r WHERE r.resource_id=target.id AND r.effect='hidden' AND r.reviewed_at>prev.reviewed_at)
            THEN RETURN 'conflict'; END IF;
            change := 'restored';
            UPDATE public.resource SET state='published',updated_at=stamp WHERE id=target.id;
        ELSE
            IF NOT EXISTS (SELECT 1 FROM public.directory_resource WHERE id=target.id) THEN RETURN 'conflict'; END IF;
            change := 'hidden';
            UPDATE public.resource SET state='unpublished',updated_at=stamp WHERE id=target.id;
        END IF;
    END IF;
    UPDATE public.rights_request SET state=CASE WHEN p_decision='accept' THEN 'accepted' ELSE 'declined' END,
      reviewer_id=actor.user_id,reason=btrim(p_reason),effect=change,affected_revision=revision,reviewed_at=stamp WHERE id=p_id;
    PERFORM public.contributor_audit(actor.user_id,'rights.review','rights',p_id::text,CASE WHEN change='none' THEN 'declined' ELSE change END);
    RETURN CASE WHEN change='none' THEN 'ok' ELSE change END;
END;
$$;

CREATE FUNCTION public.read_rights_requests(p_session text,p_staff boolean,p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF p_staff AND (actor.staff_role NOT IN ('owner','admin') OR actor.mfa_method IS DISTINCT FROM 'totp') THEN RETURN NULL; END IF;
    RETURN coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t."createdAt" DESC,t.id DESC) FROM (
      SELECT q.id,q.kind,q.state,q.effect,
        CASE WHEN p_staff OR q.user_id=actor.user_id THEN q.details END AS details,
        CASE WHEN p_staff OR q.user_id=actor.user_id THEN q.reason END AS reason,r.slug,q.created_at AS "createdAt",
        (q.kind='takedown' AND coalesce((q.state='declined' AND q.user_id=actor.user_id) OR
          (q.state='accepted' AND (r.created_by=actor.user_id OR v.author_id=actor.user_id)),false)
          AND NOT EXISTS(SELECT 1 FROM public.rights_request a WHERE a.previous_id=q.id)) AS "canAppeal",
        (q.user_id IS DISTINCT FROM actor.user_id AND prev.reviewer_id IS DISTINCT FROM actor.user_id) AS "canReview",
        prev.effect AS "previousEffect"
      FROM public.rights_request q JOIN public.resource r ON r.id=q.resource_id LEFT JOIN public.rights_request prev ON prev.id=q.previous_id
      LEFT JOIN public.resource_revision v ON v.resource_id=q.resource_id AND v.revision_no=q.affected_revision
      WHERE ((p_staff AND q.state='pending') OR (NOT p_staff AND (q.user_id=actor.user_id OR
        (q.kind='takedown' AND q.effect='hidden' AND (r.created_by=actor.user_id OR v.author_id=actor.user_id)))))
        AND (p_after IS NULL OR (q.created_at,q.id)<(SELECT created_at,id FROM public.rights_request WHERE id=p_after))
      ORDER BY q.created_at DESC,q.id DESC LIMIT 26) t),'[]'::jsonb);
END;
$$;

ALTER TABLE public.resource_submission DROP CONSTRAINT resource_submission_proposer_id_fkey, ALTER COLUMN proposer_id DROP NOT NULL;
ALTER TABLE public.resource_submission ADD CONSTRAINT resource_submission_proposer_id_fkey
    FOREIGN KEY(proposer_id) REFERENCES public.app_user(id) ON DELETE SET NULL;
DO $$
DECLARE constraint_name text;
BEGIN
    SELECT conname INTO STRICT constraint_name FROM pg_constraint WHERE conrelid='public.resource_submission'::regclass AND contype='c'
        AND pg_get_constraintdef(oid) LIKE '%assigned_reviewer_id IS DISTINCT FROM proposer_id%';
    EXECUTE format('ALTER TABLE public.resource_submission DROP CONSTRAINT %I',constraint_name);
END;
$$;
ALTER TABLE public.resource_submission ADD CONSTRAINT resource_submission_distinct_participants
    CHECK (assigned_reviewer_id IS NULL OR assigned_reviewer_id IS DISTINCT FROM proposer_id),
    ADD CONSTRAINT resource_submission_proposer_required CHECK (proposer_id IS NOT NULL OR state='published');

ALTER TABLE public.resource_review DROP CONSTRAINT resource_review_reviewer_id_fkey, ALTER COLUMN reviewer_id DROP NOT NULL;
ALTER TABLE public.resource_review ADD CONSTRAINT resource_review_reviewer_id_fkey
    FOREIGN KEY(reviewer_id) REFERENCES public.app_user(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.editorial_review_detail(p_session text,p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN NULL; END IF;
    RETURN (SELECT jsonb_build_object('id',s.id,'state',s.state,'payload',s.payload,'baseRevision',s.base_revision_no,
        'currentRevision',r.current_revision_no,'revertRevision',s.revert_revision_no,'highRisk',s.high_risk,
        'base',v.editorial_snapshot,'proposer',coalesce(u.handle,'Deleted account'),
        'canReview',(s.proposer_id IS DISTINCT FROM actor.user_id AND s.state='pending' AND (s.assigned_reviewer_id IS NULL OR s.assigned_reviewer_id=actor.user_id)
            AND NOT EXISTS(SELECT 1 FROM public.resource_review x WHERE x.submission_id=s.id AND x.reviewer_id=actor.user_id)),
        'assigned',s.assigned_reviewer_id IS NOT NULL,'assignedToMe',coalesce(s.assigned_reviewer_id=actor.user_id,false),
        'decisions',coalesce((SELECT jsonb_agg(jsonb_build_object('decision',x.decision,'reason',x.reason,'at',x.created_at,
            'reviewer',coalesce(p.handle,'Deleted account')) ORDER BY x.created_at,x.id) FROM public.resource_review x LEFT JOIN public.app_user p ON p.id=x.reviewer_id
            WHERE x.submission_id=s.id),'[]'::jsonb))
        FROM public.resource_submission s LEFT JOIN public.app_user u ON u.id=s.proposer_id
        LEFT JOIN public.resource r ON r.id=s.target_resource_id
        LEFT JOIN public.resource_revision v ON v.resource_id=r.id AND v.revision_no=s.base_revision_no WHERE s.id=p_id);
END;
$$;

CREATE FUNCTION public.account_archive(p_session text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN jsonb_build_object('status','denied'); END IF;
    IF actor.mfa_method IS DISTINCT FROM 'totp' OR actor.verified_at IS NULL OR actor.verified_at <= clock_timestamp()-interval '5 minutes'
        THEN RETURN jsonb_build_object('status','stale'); END IF;
    IF (SELECT coalesce(sum(octet_length(payload::text)),0) FROM public.resource_submission WHERE proposer_id=actor.user_id)>8388608
        THEN RETURN jsonb_build_object('status','too_large'); END IF;
    RETURN jsonb_build_object('status','ok',
      'profile',(SELECT jsonb_build_object('handle',u.handle,'displayName',u.display_name,'bio',u.bio,'visibility',u.visibility,
          'email',a.email,'emailVerified',a.email_verified,'createdAt',a.created_at) FROM public.app_user u
          JOIN public.auth_user a ON a.id=u.id WHERE u.id=actor.user_id),
      'roles',(SELECT coalesce(jsonb_agg(role ORDER BY role),'[]') FROM public.role_assignment WHERE user_id=actor.user_id),
      'submissions',(SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]') FROM (
          SELECT id,state,payload,created_at AS "createdAt" FROM public.resource_submission WHERE proposer_id=actor.user_id ORDER BY created_at,id LIMIT 5001) s),
      'reviews',(SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]') FROM (
          SELECT submission_id AS "submissionId",decision,reason,created_at AS "createdAt" FROM public.resource_review WHERE reviewer_id=actor.user_id ORDER BY created_at,id LIMIT 5001) s),
      'votes',(SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]') FROM (
          SELECT r.slug,v.value,v.updated_at AS "updatedAt" FROM public.resource_vote v JOIN public.resource r ON r.id=v.resource_id WHERE v.user_id=actor.user_id ORDER BY r.slug LIMIT 5001) s),
      'reports',(SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]') FROM (
          SELECT r.slug,e.reason_code AS "reasonCode",e.details,e.state,e.created_at AS "createdAt" FROM public.resource_report e
          JOIN public.resource r ON r.id=e.resource_id WHERE e.reporter_id=actor.user_id ORDER BY e.created_at,e.id LIMIT 5001) s),
      'applications',(SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]') FROM (
          SELECT motivation,expertise,sample_urls AS "sampleUrls",state,created_at AS "createdAt" FROM public.contributor_application
          WHERE user_id=actor.user_id ORDER BY created_at,id LIMIT 5001) s),
      'invitations',(SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]') FROM (
          SELECT state,created_at AS "createdAt",expires_at AS "expiresAt" FROM public.contributor_invite
          WHERE user_id=actor.user_id ORDER BY created_at,id LIMIT 5001) s),
      'suggestions',(SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]') FROM (
          SELECT title,body,state,staff_response AS response,created_at AS "createdAt" FROM public.suggestion
          WHERE author_id=actor.user_id ORDER BY created_at,id LIMIT 5001) s),
      'rightsRequests',(SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]') FROM (
          SELECT q.id,r.slug,q.kind,q.details,q.state,q.reason,q.created_at AS "createdAt" FROM public.rights_request q
          JOIN public.resource r ON r.id=q.resource_id WHERE q.user_id=actor.user_id ORDER BY q.created_at,q.id LIMIT 5001) s),
      'credits',(SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]') FROM (
          SELECT r.slug,c.revision_no AS revision,c.credit_type AS type,c.awarded_at AS "awardedAt",c.revoked_at AS "revokedAt"
          FROM public.resource_credit c JOIN public.resource r ON r.id=c.resource_id WHERE c.user_id=actor.user_id ORDER BY c.awarded_at,c.id LIMIT 5001) s));
END;
$$;

-- This helper is reserved for the authenticated deletion function and the migration-role restore drill.
CREATE FUNCTION public.purge_account_for_release(p_user text) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE mailbox text;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('netlore-library:' || p_user,0));
    PERFORM pg_advisory_xact_lock(1432678297,243908);
    PERFORM 1 FROM public.owner_guard WHERE singleton FOR UPDATE;
    SELECT email INTO mailbox FROM public.auth_user WHERE id=p_user FOR UPDATE;
    IF NOT FOUND THEN RETURN 'unchanged'; END IF;
    IF EXISTS (SELECT 1 FROM public.role_assignment WHERE user_id=p_user AND role='owner')
        AND EXISTS (SELECT 1 FROM public.owner_guard WHERE singleton AND owner_count<=1) THEN RETURN 'last_owner'; END IF;

    DELETE FROM public.resource_review rv USING public.resource_submission s WHERE rv.submission_id=s.id AND s.state<>'published'
        AND (s.proposer_id=p_user OR rv.reviewer_id=p_user);
    DELETE FROM public.resource_submission WHERE proposer_id=p_user AND state<>'published';
    UPDATE public.resource_review SET reason='Reviewer account deleted.' WHERE reviewer_id=p_user;
    UPDATE public.resource_report SET details='' WHERE reporter_id=p_user;
    UPDATE public.contributor_application SET private_reason='Reviewer account deleted.' WHERE reviewer_id=p_user AND private_reason IS NOT NULL;
    UPDATE public.rights_request SET details='Requester account deleted.' WHERE user_id=p_user;
    UPDATE public.rights_request SET reason='Reviewer account deleted.' WHERE reviewer_id=p_user AND reason IS NOT NULL;
    DELETE FROM public.suggestion WHERE author_id=p_user;
    -- Better Auth 1.7.29 stores reset user IDs as values and hashes email-OTP identifiers as base64url SHA-256.
    DELETE FROM public.auth_verification WHERE value=p_user OR identifier IN ('email-verification-otp-' || lower(mailbox),
        rtrim(translate(encode(sha256(convert_to('email-verification-otp-' || lower(mailbox),'UTF8')),'base64'),'+/','-_'),'='));
    DELETE FROM public.auth_user WHERE id=p_user;
    RETURN 'ok';
END;
$$;

CREATE FUNCTION public.delete_own_account(p_session text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE outcome text;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('netlore-library:' || actor.user_id,0));
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF actor.mfa_method IS DISTINCT FROM 'totp' OR actor.verified_at IS NULL OR actor.verified_at<=clock_timestamp()-interval '5 minutes'
        THEN RETURN 'stale'; END IF;
    outcome := public.purge_account_for_release(actor.user_id);
    IF outcome='ok' THEN
        INSERT INTO public.account_deletion(user_id) VALUES(actor.user_id);
        INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
        VALUES(NULL,'account.delete','account',actor.user_id,'deleted',gen_random_uuid(),'account_request');
    END IF;
    RETURN outcome;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_auth_budget(text,integer,integer),public.submit_rights_request(text,text,uuid,text),
    public.review_rights_request(text,uuid,text,text),public.read_rights_requests(text,boolean,uuid),public.account_archive(text),
    public.purge_account_for_release(text),public.delete_own_account(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_auth_budget(text,integer,integer),public.submit_rights_request(text,text,uuid,text),
    public.review_rights_request(text,uuid,text,text),public.read_rights_requests(text,boolean,uuid),public.account_archive(text),public.delete_own_account(text) TO netlore_runtime;
