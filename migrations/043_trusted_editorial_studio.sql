-- Admin Experience V2. Existing approvals, audit events and published revisions are retained.
DO $$
DECLARE prior text;
BEGIN
    SELECT substring(pg_get_constraintdef(oid) FROM 7) INTO STRICT prior FROM pg_constraint
        WHERE conrelid='public.feature_flag'::regclass AND conname='feature_flag_key_check';
    ALTER TABLE public.feature_flag DROP CONSTRAINT feature_flag_key_check;
    EXECUTE 'ALTER TABLE public.feature_flag ADD CONSTRAINT feature_flag_key_check CHECK (' || prior ||
        ' OR key=''trusted_editorial_publishing'')';
END $$;
INSERT INTO public.feature_flag(key,enabled) VALUES ('trusted_editorial_publishing',true);

CREATE FUNCTION public.trusted_editorial_actor(p_user text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
    SELECT EXISTS (SELECT FROM public.feature_flag WHERE key='trusted_editorial_publishing' AND enabled)
      AND EXISTS (SELECT FROM public.role_assignment WHERE user_id=p_user AND role IN ('owner','admin'));
$$;
REVOKE ALL ON FUNCTION public.trusted_editorial_actor(text) FROM PUBLIC,netlore_runtime;

CREATE FUNCTION public.editorial_publication_policy(p_session text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT enabled FROM public.feature_flag WHERE key='trusted_editorial_publishing'
      AND EXISTS (SELECT FROM public.platform_context(p_session) WHERE staff_role IN ('owner','admin'));
$$;

DO $$
DECLARE prior text;
BEGIN
    SELECT substring(pg_get_constraintdef(oid) FROM 7) INTO STRICT prior FROM pg_constraint
        WHERE conrelid='public.audit_event'::regclass AND conname='audit_event_target_action_check';
    ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check;
    EXECUTE 'ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK (' || prior ||
      ' OR (target_type=''editorial_policy'' AND action=''editorial.policy'' AND value IN (''true'',''false'') AND reason_code=''staff_request''))';
END $$;

CREATE FUNCTION public.set_editorial_publication_policy(p_session text,p_trusted boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role <> 'owner' THEN RETURN 'denied'; END IF;
    IF p_trusted IS NULL THEN RETURN 'invalid'; END IF;
    UPDATE public.feature_flag SET enabled=p_trusted,updated_at=clock_timestamp(),updated_by=actor.user_id
      WHERE key='trusted_editorial_publishing' AND enabled IS DISTINCT FROM p_trusted;
    IF NOT FOUND THEN RETURN 'unchanged'; END IF;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
      VALUES(actor.user_id,'editorial.policy','editorial_policy','trusted_editorial_publishing',
        p_trusted::text,gen_random_uuid(),'staff_request');
    RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.editorial_publication_policy(text),public.set_editorial_publication_policy(text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.editorial_publication_policy(text),public.set_editorial_publication_policy(text,boolean) TO netlore_runtime;

CREATE FUNCTION public.editorial_studio_activity(p_session text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT jsonb_build_object(
      'imports',(SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.at DESC),'[]') FROM
        (SELECT selection,created_at AS at FROM public.staff_content_import ORDER BY created_at DESC LIMIT 5) i),
      'publications',(SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.at DESC),'[]') FROM
        (SELECT target_type AS kind,value,occurred_at AS at FROM public.audit_event
           WHERE action IN ('resource.publish','archive.publish') OR
             (action IN ('fandom.change','creator.change','starter_pack.change') AND value='publish')
           ORDER BY occurred_at DESC,id DESC LIMIT 5) a))
    WHERE EXISTS (SELECT FROM public.platform_context(p_session) WHERE staff_role IN ('owner','admin'));
$$;
REVOKE ALL ON FUNCTION public.editorial_studio_activity(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.editorial_studio_activity(text) TO netlore_runtime;

CREATE FUNCTION public.editorial_studio_inventory(p_session text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH refs AS (
    SELECT 'resources' AS module,slug,title,'published' AS state,'/admin/resources' AS href,
      (SELECT max(h.published_at) FROM public.directory_history h WHERE h.resource_id=r.id) AS updated
      FROM public.directory_resource r
    UNION ALL SELECT 'resources',s.payload->>'slug',s.payload->>'title','draft','/admin/reviews/'||s.id,s.updated_at
      FROM public.resource_submission s WHERE s.state='pending'
    UNION ALL SELECT 'fandoms',c.slug,r.title,c.state,'/admin/fandoms/'||c.slug,c.updated_at
      FROM netlore_fandom.community c JOIN netlore_fandom.revision r ON (r.community_id,r.number)=(c.id,coalesce(c.current_no,c.head))
    UNION ALL SELECT 'fandoms',c.slug,r.title,'draft','/admin/fandoms/'||c.slug,r.created_at
      FROM netlore_fandom.community c JOIN netlore_fandom.revision r ON (r.community_id,r.number)=(c.id,c.head) WHERE c.current_no<c.head
    UNION ALL SELECT 'archive',e.slug,r.title,e.state,'/admin/archive/'||e.slug,e.updated_at
      FROM netlore_archive.archive_entry e JOIN netlore_archive.archive_revision r ON (r.entry_id,r.revision_no)=(e.id,e.current_revision_no)
    UNION ALL SELECT 'archive',e.slug,r.title,'draft','/admin/archive/'||e.slug||'?revision='||r.revision_no,e.updated_at
      FROM netlore_archive.archive_entry e JOIN netlore_archive.archive_revision r ON r.entry_id=e.id
      WHERE r.state='pending' AND e.state<>'hidden'
    UNION ALL SELECT 'creators',c.slug,r.title,c.state,'/admin/creators/'||c.slug,r.published_at
      FROM netlore_creator.creator c JOIN netlore_creator.revision r ON (r.creator_id,r.number)=(c.id,coalesce(c.current_no,c.head))
    UNION ALL SELECT 'creators',c.slug,r.title,'draft','/admin/creators/'||c.slug,NULL
      FROM netlore_creator.creator c JOIN netlore_creator.revision r ON (r.creator_id,r.number)=(c.id,c.head) WHERE c.current_no<c.head
    UNION ALL SELECT 'packs',p.slug,r.title,p.state,'/admin/starter-packs/'||p.slug,r.published_at
      FROM netlore_pack.pack p JOIN netlore_pack.revision r ON (r.pack_id,r.number)=(p.id,coalesce(p.current_no,p.head))
    UNION ALL SELECT 'packs',p.slug,r.title,'draft','/admin/starter-packs/'||p.slug,NULL
      FROM netlore_pack.pack p JOIN netlore_pack.revision r ON (r.pack_id,r.number)=(p.id,p.head) WHERE p.current_no<p.head
  )
  SELECT coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM (SELECT * FROM refs ORDER BY updated DESC NULLS LAST,module,slug,href LIMIT 501) r),'[]')
    WHERE EXISTS (SELECT FROM public.platform_context(p_session) WHERE staff_role IN ('owner','admin'));
$$;
REVOKE ALL ON FUNCTION public.editorial_studio_inventory(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.editorial_studio_inventory(text) TO netlore_runtime;

CREATE FUNCTION public.editorial_studio_resource_check(p_session text,p_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE proposal public.resource_submission%ROWTYPE;
DECLARE detail jsonb;
BEGIN
    detail := public.editorial_review_detail(p_session,p_id);
    IF NOT coalesce((detail->>'canPublish')::boolean,false) THEN RETURN 'denied'; END IF;
    SELECT * INTO proposal FROM public.resource_submission WHERE id=p_id;
    IF NOT FOUND OR proposal.state<>'pending' THEN RETURN 'conflict'; END IF;
    IF proposal.high_risk THEN RETURN 'individual_review'; END IF;
    IF proposal.base_revision_no IS DISTINCT FROM (detail->>'currentRevision')::integer OR
       (proposal.target_resource_id IS NOT NULL AND NOT EXISTS
           (SELECT FROM public.directory_resource WHERE id=proposal.target_resource_id))
       OR NOT public.editorial_valid_payload(proposal.payload) OR EXISTS (
           SELECT FROM public.resource r WHERE r.id IS DISTINCT FROM proposal.target_resource_id
             AND (r.slug=proposal.payload->>'slug' OR r.canonical_url=proposal.payload->>'canonicalUrl')
       ) THEN RETURN 'conflict'; END IF;
    RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.editorial_studio_resource_check(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.editorial_studio_resource_check(text,uuid) TO netlore_runtime;

-- Enforce reviewer policy in authenticated mutation functions. Historical revisions may retain
-- a same-person reviewer after policy changes, so a table-wide inequality is inappropriate.
DO $$
DECLARE c record;
BEGIN
    FOR c IN SELECT conrelid::regclass AS relation,conname FROM pg_constraint
      WHERE contype='c' AND conrelid IN ('netlore_fandom.revision'::regclass,'netlore_fandom.resource_link'::regclass,
        'netlore_fandom.archive_link'::regclass,'netlore_archive.archive_revision'::regclass,
        'netlore_creator.revision'::regclass,'netlore_pack.revision'::regclass)
      AND regexp_replace(pg_get_expr(conbin,conrelid),'[() ]','','g') IN ('author_id<>reviewer_id','proposed_by<>reviewed_by')
    LOOP
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',c.relation,c.conname);
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.editorial_no_self_review() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
    IF EXISTS (SELECT FROM public.resource_submission s WHERE s.id=NEW.submission_id AND s.proposer_id=NEW.reviewer_id
        AND (NEW.decision <> 'approve' OR s.high_risk OR NOT public.trusted_editorial_actor(NEW.reviewer_id))) THEN
        RAISE EXCEPTION 'This proposal requires independent review' USING ERRCODE='23514',CONSTRAINT='resource_review_no_self_review';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER resource_review_no_self_review ON public.resource_review;
CREATE TRIGGER resource_review_no_self_review BEFORE INSERT OR UPDATE OF submission_id,reviewer_id,decision
ON public.resource_review FOR EACH ROW EXECUTE FUNCTION public.editorial_no_self_review();

CREATE OR REPLACE FUNCTION public.editorial_review(p_session text, p_id uuid, p_base integer, p_decision text, p_reason text)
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
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    IF p_decision IS NULL OR p_decision NOT IN ('claim','release','approve','reject') THEN RETURN 'invalid'; END IF;
    IF p_decision IN ('approve','reject') AND (p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500) THEN RETURN 'invalid'; END IF;
    IF p_decision = 'approve' AND actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    IF p_decision = 'approve' THEN PERFORM pg_advisory_xact_lock(1432678297, 243908); END IF;
    SELECT * INTO proposal FROM public.resource_submission s WHERE s.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF proposal.proposer_id = actor.user_id AND NOT (p_decision='approve' AND NOT proposal.high_risk AND public.trusted_editorial_actor(actor.user_id)) THEN RETURN 'self_review'; END IF;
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
        'canPublish',(actor.staff_role IN ('owner','admin') AND s.state='pending'
            AND (s.assigned_reviewer_id IS NULL OR s.assigned_reviewer_id=actor.user_id)
            AND NOT EXISTS(SELECT 1 FROM public.resource_review x WHERE x.submission_id=s.id AND x.reviewer_id=actor.user_id)
            AND (s.proposer_id IS DISTINCT FROM actor.user_id OR (NOT s.high_risk AND public.trusted_editorial_actor(actor.user_id)))),
        'assigned',s.assigned_reviewer_id IS NOT NULL,'assignedToMe',coalesce(s.assigned_reviewer_id=actor.user_id,false),
        'decisions',coalesce((SELECT jsonb_agg(jsonb_build_object('decision',x.decision,'reason',x.reason,'at',x.created_at,
            'reviewer',coalesce(p.handle,'Deleted account')) ORDER BY x.created_at,x.id) FROM public.resource_review x LEFT JOIN public.app_user p ON p.id=x.reviewer_id
            WHERE x.submission_id=s.id),'[]'::jsonb))
        FROM public.resource_submission s LEFT JOIN public.app_user u ON u.id=s.proposer_id
        LEFT JOIN public.resource r ON r.id=s.target_resource_id
        LEFT JOIN public.resource_revision v ON v.resource_id=r.id AND v.revision_no=s.base_revision_no WHERE s.id=p_id);
END;
$$;

CREATE OR REPLACE FUNCTION netlore_fandom.fandom_staff(p_session text, p_slug text, p_after text, p_assigned_only boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE global_editor boolean;
DECLARE target netlore_fandom.community%ROWTYPE;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN NULL; END IF;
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
        'canPublish', NOT p_assigned_only AND actor.staff_role IN ('owner','admin') AND (r.author_id IS DISTINCT FROM actor.user_id OR public.trusted_editorial_actor(actor.user_id)),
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
                NOT l.approved AND p.slug IS NOT NULL AND (l.proposed_by IS DISTINCT FROM actor.user_id OR (NOT p_assigned_only AND public.trusted_editorial_actor(actor.user_id))) AS "canApprove"
            FROM netlore_fandom.resource_link l LEFT JOIN public.directory_resource p ON p.id = l.target_id WHERE l.community_id = target.id
            UNION ALL
            SELECT 'archive', l.target_id, l.proposal_id, p.slug, p.title, l.spoiler, l.approved,
                NOT l.approved AND p.slug IS NOT NULL AND (l.proposed_by IS DISTINCT FROM actor.user_id OR (NOT p_assigned_only AND public.trusted_editorial_actor(actor.user_id)))
            FROM netlore_fandom.archive_link l JOIN netlore_archive.archive_entry e ON e.id = l.target_id
            LEFT JOIN public.archive_catalog p ON p.slug = e.slug WHERE l.community_id = target.id
        ) link)
    ) FROM netlore_fandom.revision r WHERE (r.community_id,r.number) = (target.id,target.head));
END;
$$;

CREATE OR REPLACE FUNCTION netlore_fandom.fandom_mutate(p_session text, p_operation text, p_slug text, p_expected integer, p jsonb)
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
    IF NOT FOUND THEN RETURN 'denied'; END IF;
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
                WHERE (community_id, number) = (target.id, target.head) AND (author_id IS DISTINCT FROM actor.user_id OR public.trusted_editorial_actor(actor.user_id));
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
                    EXECUTE format('UPDATE %s SET approved=true, reviewed_by=$3 WHERE community_id=$1 AND target_id=$2 AND proposal_id=$4 AND NOT approved AND (proposed_by IS DISTINCT FROM $3 OR $5)', relation)
                        USING target.id, item_id, actor.user_id, (p->>'token')::uuid, (manager AND public.trusted_editorial_actor(actor.user_id));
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

CREATE OR REPLACE FUNCTION public.archive_staff(p_session text, p_slug text, p_after text, p_revision integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN NULL; END IF;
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
            'canPublish', actor.staff_role IN ('owner','admin') AND r.author_id IS NOT NULL AND
                (r.author_id <> actor.user_id OR (e.kind <> 'ratio' AND public.trusted_editorial_actor(actor.user_id))),
            'document', netlore_archive.document(r.entry_id,r.revision_no))
            FROM netlore_archive.archive_revision r WHERE r.entry_id = e.id
                AND (p_revision IS NULL OR r.revision_no = p_revision) ORDER BY r.revision_no DESC LIMIT 1))
        FROM netlore_archive.archive_entry e WHERE e.slug = p_slug);
END;
$$;

CREATE OR REPLACE FUNCTION public.decide_archive(p_session text, p_slug text, p_revision integer, p_decision text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target netlore_archive.archive_entry%ROWTYPE;
DECLARE proposed netlore_archive.archive_revision%ROWTYPE;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    IF p_decision IS NULL OR p_decision NOT IN ('publish','reject','hide') THEN RETURN 'invalid'; END IF;
    IF p_decision IN ('hide','publish') AND actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    SELECT * INTO target FROM netlore_archive.archive_entry e WHERE e.slug = p_slug FOR UPDATE;
    IF NOT FOUND OR target.state = 'hidden' THEN RETURN 'conflict'; END IF;
    IF p_decision = 'hide' THEN
        IF target.state <> 'published' OR p_revision IS DISTINCT FROM target.current_revision_no THEN RETURN 'conflict'; END IF;
        UPDATE netlore_archive.archive_entry SET state = 'hidden', updated_at = clock_timestamp() WHERE id = target.id;
    ELSE
        SELECT * INTO proposed FROM netlore_archive.archive_revision r WHERE (r.entry_id,r.revision_no) = (target.id,p_revision);
        IF NOT FOUND OR proposed.state <> 'pending' THEN RETURN 'conflict'; END IF;
        IF proposed.author_id IS NULL OR (proposed.author_id = actor.user_id AND NOT (p_decision='publish' AND target.kind <> 'ratio' AND public.trusted_editorial_actor(actor.user_id))) THEN RETURN 'self_review'; END IF;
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

CREATE OR REPLACE FUNCTION public.creator_staff(p_session text,p_slug text,p_query text,p_state text,p_after text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN NULL; END IF;
    IF p_slug IS NULL THEN RETURN (WITH matches AS MATERIALIZED (
        SELECT c.slug,c.state,r.title FROM netlore_creator.creator c JOIN netlore_creator.revision r ON (r.creator_id,r.number)=(c.id,c.head)
        WHERE (p_state IS NULL OR c.state=p_state) AND (coalesce(p_query,'')='' OR strpos(lower(r.title),lower(p_query))>0 OR strpos(c.slug,lower(p_query))>0)
    ) SELECT jsonb_build_object('count',(SELECT count(*) FROM matches),'rows',coalesce((
        SELECT jsonb_agg(to_jsonb(m) ORDER BY m.slug) FROM (SELECT * FROM matches WHERE p_after IS NULL OR slug>p_after ORDER BY slug LIMIT 26) m),'[]')));
    END IF;
    RETURN (SELECT jsonb_build_object('slug',c.slug,'state',c.state,'head',c.head,'current',c.current_no,'title',r.title,
        'summary',r.summary,'description',r.description,'aliases',r.aliases,'tags',r.tags,'classifications',r.classifications,
        'canWithdraw',actor.staff_role IN ('owner','admin'),
        'canPublish',actor.staff_role IN ('owner','admin') AND (r.author_id IS DISTINCT FROM actor.user_id OR public.trusted_editorial_actor(actor.user_id)) AND c.head IS DISTINCT FROM c.current_no,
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

CREATE OR REPLACE FUNCTION public.creator_mutate(p_session text,p_operation text,p_slug text,p_head integer,p jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE c netlore_creator.creator%ROWTYPE;
DECLARE item jsonb;
DECLARE target uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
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
        IF EXISTS (SELECT FROM netlore_creator.association a
            WHERE (a.creator_id,a.number)=(c.id,c.head) AND
              ((a.fandom_id IS NOT NULL AND NOT EXISTS (SELECT FROM public.fandom_catalog f WHERE f.id=a.fandom_id))
               OR (a.resource_id IS NOT NULL AND NOT EXISTS (SELECT FROM public.directory_resource r WHERE r.id=a.resource_id))
               OR (a.archive_id IS NOT NULL AND NOT EXISTS (
                   SELECT FROM netlore_archive.archive_entry e JOIN public.archive_catalog v ON v.slug=e.slug WHERE e.id=a.archive_id))))
            THEN RETURN 'conflict'; END IF;
        UPDATE netlore_creator.revision SET reviewer_id=actor.user_id,published_at=clock_timestamp()
            WHERE (creator_id,number)=(c.id,c.head) AND (author_id IS DISTINCT FROM actor.user_id OR public.trusted_editorial_actor(actor.user_id));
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

CREATE OR REPLACE FUNCTION public.starter_pack_staff(p_session text,p_slug text,p_after text)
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
            AND r.author_id IS NOT NULL AND (r.author_id<>actor.user_id OR public.trusted_editorial_actor(actor.user_id)),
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

CREATE OR REPLACE FUNCTION public.starter_pack_mutate(p_session text,p_operation text,p_slug text,p_head integer,payload jsonb)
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
        IF revision.author_id IS NULL OR (revision.author_id=actor.user_id AND NOT public.trusted_editorial_actor(actor.user_id)) THEN RETURN 'self_review'; END IF;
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
