-- Trusted publishers can reject exact copies of their own submitted base,
-- even after a newer revision goes live. Claim and publication rules are unchanged.
CREATE FUNCTION public.editorial_can_reject_unchanged(p_user text, proposal public.resource_submission)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
    SELECT proposal.proposer_id IS NOT DISTINCT FROM p_user AND p_user IS NOT NULL
        AND proposal.state='pending' AND NOT proposal.high_risk AND proposal.revert_revision_no IS NULL
        AND proposal.assigned_reviewer_id IS NULL
        AND public.trusted_editorial_actor(p_user)
        AND NOT EXISTS (SELECT FROM public.resource_review x WHERE x.submission_id=proposal.id)
        AND EXISTS (SELECT FROM public.resource_revision v WHERE v.resource_id=proposal.target_resource_id
            AND v.revision_no=proposal.base_revision_no AND v.published_at IS NOT NULL
            AND v.redacted_at IS NULL AND v.editorial_snapshot=proposal.payload);
$$;
REVOKE ALL ON FUNCTION public.editorial_can_reject_unchanged(text,public.resource_submission) FROM PUBLIC,netlore_runtime;

CREATE OR REPLACE FUNCTION public.editorial_no_self_review() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
    IF EXISTS (SELECT FROM public.resource_submission s WHERE s.id=NEW.submission_id AND s.proposer_id=NEW.reviewer_id
        AND NOT ((NEW.decision='approve' AND NOT s.high_risk AND public.trusted_editorial_actor(NEW.reviewer_id))
            OR (NEW.decision='reject' AND public.editorial_can_reject_unchanged(NEW.reviewer_id,s)))) THEN
        RAISE EXCEPTION 'This proposal requires independent review' USING ERRCODE='23514',CONSTRAINT='resource_review_no_self_review';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.editorial_review_detail(p_session text,p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN NULL; END IF;
    RETURN (SELECT jsonb_build_object('id',s.id,'state',s.state,'payload',s.payload,'baseRevision',s.base_revision_no,
        'currentRevision',r.current_revision_no,'revertRevision',s.revert_revision_no,'highRisk',s.high_risk,
        'base',v.editorial_snapshot,'proposer',coalesce(u.handle,'Deleted account'),
        'canReview',(s.proposer_id IS DISTINCT FROM actor.user_id AND s.state='pending' AND (s.assigned_reviewer_id IS NULL OR s.assigned_reviewer_id=actor.user_id)
            AND NOT EXISTS(SELECT 1 FROM public.resource_review x WHERE x.submission_id=s.id AND x.reviewer_id=actor.user_id)),
        'canRejectUnchanged',public.editorial_can_reject_unchanged(actor.user_id,s),
        'canPublish',eligibility.status='ok','publicationStatus',eligibility.status,
        'assigned',s.assigned_reviewer_id IS NOT NULL,'assignedToMe',coalesce(s.assigned_reviewer_id=actor.user_id,false),
        'decisions',coalesce((SELECT jsonb_agg(jsonb_build_object('decision',x.decision,'reason',x.reason,'at',x.created_at,
            'reviewer',coalesce(p.handle,'Deleted account')) ORDER BY x.created_at,x.id) FROM public.resource_review x LEFT JOIN public.app_user p ON p.id=x.reviewer_id
            WHERE x.submission_id=s.id),'[]'::jsonb))
        FROM public.resource_submission s LEFT JOIN public.app_user u ON u.id=s.proposer_id
        LEFT JOIN public.resource r ON r.id=s.target_resource_id
        LEFT JOIN public.resource_revision v ON v.resource_id=r.id AND v.revision_no=s.base_revision_no
        CROSS JOIN LATERAL (SELECT public.editorial_resource_publication_status(actor.user_id,actor.staff_role,s) AS status) eligibility
        WHERE s.id=p_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.editorial_review(p_session text, p_id uuid, p_base integer, p_decision text, p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE proposal public.resource_submission%ROWTYPE;
DECLARE published_id uuid;
DECLARE next_revision integer;
DECLARE snapshot jsonb;
DECLARE request_id uuid := gen_random_uuid();
DECLARE stamp timestamptz := clock_timestamp();
DECLARE approvals integer;
DECLARE eligibility text;
DECLARE note text := public.clean_editorial_note(p_reason);
DECLARE initial_publication boolean;
DECLARE review_reason text;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    IF p_decision IS NULL OR p_decision NOT IN ('claim','release','approve','reject') THEN RETURN 'invalid'; END IF;
    IF p_decision IN ('approve','reject') AND char_length(note)>500 THEN RETURN 'invalid'; END IF;
    IF p_decision='reject' AND note IS NULL THEN RETURN 'reason_required'; END IF;
    IF p_decision = 'approve' AND actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    IF p_decision = 'approve' THEN PERFORM pg_advisory_xact_lock(1432678297, 243908); END IF;
    SELECT * INTO proposal FROM public.resource_submission s WHERE s.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF p_decision <> 'approve' AND proposal.proposer_id = actor.user_id
        AND NOT (p_decision='reject' AND public.editorial_can_reject_unchanged(actor.user_id,proposal))
    THEN RETURN 'self_review'; END IF;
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
            PERFORM 1 FROM public.resource r WHERE r.id=proposal.target_resource_id FOR UPDATE;
        END IF;
        eligibility := public.editorial_resource_publication_status(actor.user_id,actor.staff_role,proposal);
        IF eligibility IN ('stale','target_unavailable','invalid_payload','duplicate') THEN RETURN 'conflict'; END IF;
        IF eligibility <> 'ok' THEN RETURN eligibility; END IF;
        initial_publication := proposal.target_resource_id IS NULL;
        IF note IS NULL AND (NOT initial_publication OR proposal.high_risk OR proposal.revert_revision_no IS NOT NULL) THEN
            RETURN 'reason_required';
        END IF;
    END IF;

    review_reason := coalesce(note, public.editorial_publication_reason(initial_publication));
    INSERT INTO public.resource_review(submission_id,reviewer_id,decision,reason) VALUES(p_id,actor.user_id,p_decision,review_reason);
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
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code,publication_reason,editorial_note)
        VALUES(actor.user_id,'resource.publish','resource',snapshot->>'slug',
            CASE WHEN proposal.revert_revision_no IS NULL THEN 'approved' ELSE 'reverted' END,request_id,'staff_request',
            public.editorial_publication_reason(initial_publication),note);
    RETURN 'published';
END;
$$;
