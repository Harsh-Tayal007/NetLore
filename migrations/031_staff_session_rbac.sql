-- Admin operations use live sessions and database roles. Account-security proofs remain separate.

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

CREATE OR REPLACE FUNCTION public.platform_snapshot(p_session text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role = 'member' THEN RETURN NULL; END IF;
    IF actor.staff_role NOT IN ('owner', 'admin') THEN RETURN '{}'::jsonb; END IF;
    RETURN jsonb_build_object(
        'roles', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.handle, r.role) FROM (
            SELECT u.handle, a.role FROM public.role_assignment a JOIN public.app_user u ON u.id = a.user_id
            ORDER BY u.handle, a.role LIMIT 100
        ) r), '[]'::jsonb),
        'audit', coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id::bigint DESC) FROM (
            SELECT a.id::text AS id, a.action, a.target_type, a.reason_code, a.occurred_at, a.value,
                CASE WHEN a.target_type = 'role' THEN u.handle ELSE a.target_id END AS target
            FROM public.audit_event a LEFT JOIN public.app_user u ON a.target_type = 'role' AND a.target_id = u.id
            ORDER BY a.id DESC LIMIT 30
        ) e), '[]'::jsonb),
        'registrationEnabled', (SELECT enabled FROM public.feature_flag WHERE key = 'local_registration')
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_mutate(
    p_session text, p_action text, p_target text, p_value text, p_request uuid
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target text;
BEGIN
    PERFORM 1 FROM public.owner_guard WHERE singleton FOR UPDATE;
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner', 'admin') THEN
        RETURN 'denied';
    END IF;

    IF p_action = 'flag.set' AND p_target = 'local_registration' AND p_value IN ('true', 'false') THEN
        UPDATE public.feature_flag SET enabled = p_value::boolean, updated_by = actor.user_id,
            updated_at = clock_timestamp() WHERE key = p_target AND enabled IS DISTINCT FROM p_value::boolean;
        IF NOT FOUND THEN RETURN 'unchanged'; END IF;
        target := p_target;
    ELSIF p_action IN ('role.grant', 'role.revoke') AND p_value IN ('editor', 'moderator', 'admin', 'owner') THEN
        SELECT id INTO target FROM public.app_user WHERE lower(handle) = lower(p_target);
        IF NOT FOUND THEN RETURN 'not_found'; END IF;
        IF actor.staff_role = 'admin' AND (p_value IN ('owner', 'admin') OR EXISTS (
            SELECT 1 FROM public.role_assignment WHERE user_id = target AND role IN ('owner', 'admin')
        )) THEN RETURN 'denied'; END IF;
        IF p_action = 'role.grant' THEN
            INSERT INTO public.role_assignment (user_id, role) VALUES (target, p_value) ON CONFLICT DO NOTHING;
        ELSE
            IF p_value = 'owner' AND EXISTS (SELECT 1 FROM public.owner_guard WHERE owner_count <= 1)
               AND EXISTS (SELECT 1 FROM public.role_assignment WHERE user_id = target AND role = 'owner')
            THEN RETURN 'last_owner'; END IF;
            DELETE FROM public.role_assignment WHERE user_id = target AND role = p_value;
        END IF;
        IF NOT FOUND THEN RETURN 'unchanged'; END IF;
    ELSE
        RETURN 'denied';
    END IF;
    INSERT INTO public.audit_event (actor_id, action, target_type, target_id, value, request_id, reason_code)
    VALUES (actor.user_id, p_action, CASE WHEN p_action = 'flag.set' THEN 'flag' ELSE 'role' END,
        target, p_value, p_request, 'staff_request');
    RETURN 'ok';
END;
$$;

CREATE OR REPLACE FUNCTION public.editorial_viewer(p_session text, p_slug text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
    SELECT jsonb_build_object('verified',public.editorial_verified(a.user_id), 'vote',coalesce(v.value,0),
        'canPropose',public.editorial_verified(a.user_id) OR coalesce(a.staff_role IN ('owner','admin','editor','moderator'),false),
        'canManage', coalesce(a.staff_role IN ('owner','admin','editor'),false))
    FROM public.platform_context(p_session) a LEFT JOIN public.directory_resource r ON r.slug = p_slug
    LEFT JOIN public.resource_vote v ON v.resource_id = r.id AND v.user_id = a.user_id;
$$;

CREATE OR REPLACE FUNCTION public.editorial_submit(p_session text, p_target uuid, p_base integer, p_key uuid, p_payload jsonb,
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
        IF actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    ELSIF NOT public.editorial_verified(actor.user_id) AND NOT coalesce(actor.staff_role <> 'member',false) THEN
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

CREATE OR REPLACE FUNCTION public.editorial_report_review(p_session text, p_id uuid, p_outcome text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE report public.resource_report%ROWTYPE;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','moderator') THEN RETURN 'denied'; END IF;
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

CREATE OR REPLACE FUNCTION public.editorial_queue(p_session text, p_kind text, p_state text, p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN NULL; END IF;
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
        'assigned',s.assigned_reviewer_id IS NOT NULL,'assignedToMe',coalesce(s.assigned_reviewer_id=actor.user_id,false),
        'decisions',coalesce((SELECT jsonb_agg(jsonb_build_object('decision',x.decision,'reason',x.reason,'at',x.created_at,
            'reviewer',coalesce(p.handle,'Deleted account')) ORDER BY x.created_at,x.id) FROM public.resource_review x LEFT JOIN public.app_user p ON p.id=x.reviewer_id
            WHERE x.submission_id=s.id),'[]'::jsonb))
        FROM public.resource_submission s LEFT JOIN public.app_user u ON u.id=s.proposer_id
        LEFT JOIN public.resource r ON r.id=s.target_resource_id
        LEFT JOIN public.resource_revision v ON v.resource_id=r.id AND v.revision_no=s.base_revision_no WHERE s.id=p_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.contributor_staff(p_session text,p_action text,p_id uuid,p jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE applicant public.contributor_application%ROWTYPE;
DECLARE target text;
DECLARE decision text;
DECLARE result text;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF p_action='respond' AND actor.staff_role IN ('owner','admin','moderator') THEN
        IF NOT (char_length(btrim(p->>'response')) BETWEEN 1 AND 1000) IS TRUE THEN RETURN 'invalid'; END IF;
        UPDATE public.suggestion SET state='reviewed',staff_response=btrim(p->>'response')
            WHERE id=p_id AND state='pending' AND author_id IS DISTINCT FROM actor.user_id;
        IF NOT FOUND THEN RETURN 'conflict'; END IF;
        PERFORM public.contributor_audit(actor.user_id,'contributor.suggestion','suggestion',p_id::text,'reviewed');
        RETURN 'ok';
    END IF;

    IF actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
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

CREATE OR REPLACE FUNCTION public.contributor_queue(p_session text,p_kind text,p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN NULL; END IF;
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

CREATE OR REPLACE FUNCTION public.review_rights_request(p_session text,p_id uuid,p_decision text,p_reason text) RETURNS text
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
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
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

CREATE OR REPLACE FUNCTION public.read_rights_requests(p_session text,p_staff boolean,p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF p_staff AND (actor.staff_role NOT IN ('owner','admin')) THEN RETURN NULL; END IF;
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

CREATE OR REPLACE FUNCTION public.resource_recheck_status(p_session text, p_slug text, p_revision integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    IF NOT netlore_jobs.monitor_ready() THEN RETURN 'disabled'; END IF;
    IF NOT EXISTS (
        SELECT FROM public.directory_resource r JOIN netlore_jobs.monitor_permission p
            ON p.resource_id = r.id AND p.revision = r.revision
        WHERE r.slug = p_slug AND r.revision = p_revision AND p.expires_at > clock_timestamp()
    ) THEN RETURN 'unapproved'; END IF;
    RETURN 'ready';
END;
$$;

CREATE OR REPLACE FUNCTION public.request_resource_recheck(p_session text, p_slug text, p_revision integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    gate text;
    target record;
    queued uuid;
BEGIN
    gate := public.resource_recheck_status(p_session, p_slug, p_revision);
    IF gate <> 'ready' THEN RETURN gate; END IF;
    PERFORM 1 FROM netlore_jobs.monitor_dispatch WHERE singleton FOR UPDATE;
    gate := public.resource_recheck_status(p_session, p_slug, p_revision);
    IF gate <> 'ready' THEN RETURN gate; END IF;
    SELECT id, host INTO target FROM public.directory_resource WHERE slug = p_slug AND revision = p_revision;
    IF NOT FOUND THEN RETURN 'unapproved'; END IF;
    queued := netlore_jobs.enqueue_monitor(target.id, p_revision, target.host, clock_timestamp());
    IF queued IS NULL THEN RETURN 'limited'; END IF;
    INSERT INTO public.audit_event(actor_id, action, target_type, target_id, value, request_id, reason_code)
    SELECT user_id, 'resource.recheck', 'resource', p_slug, 'queued', queued, 'staff_request'
    FROM public.platform_context(p_session)
    WHERE staff_role IN ('owner','admin');
    IF NOT FOUND THEN RAISE EXCEPTION 'Staff authorization changed.'; END IF;
    RETURN 'queued';
END;
$$;

CREATE OR REPLACE FUNCTION public.operations_snapshot(p_session text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    actor record;
    measured_at timestamptz := statement_timestamp();
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner', 'admin')
        THEN RETURN NULL; END IF;

    RETURN jsonb_build_object(
        'measuredAt', measured_at,
        'canRetry', true,
        'fetchReady', netlore_jobs.monitor_ready(),
        'queue', (
            SELECT jsonb_build_object(
                'queued', count(*) FILTER (WHERE state = 'queued'),
                'running', count(*) FILTER (WHERE state = 'running' AND lease_expires_at > measured_at),
                'expired', count(*) FILTER (WHERE state = 'running' AND lease_expires_at <= measured_at),
                'dead', count(*) FILTER (WHERE state = 'dead'),
                'oldestQueuedAt', min(enqueued_at) FILTER (WHERE state = 'queued')
            ) FROM netlore_jobs.job WHERE state IN ('queued', 'running', 'dead')
        ),
        'lastCompletedAt', (SELECT finished_at FROM netlore_jobs.job WHERE state = 'done' ORDER BY finished_at DESC LIMIT 1),
        'lastCheckAt', (SELECT checked_at FROM netlore_jobs.health_check ORDER BY checked_at DESC LIMIT 1),
        'lastSuccessAt', (SELECT checked_at FROM netlore_jobs.health_check WHERE outcome = 'up' ORDER BY checked_at DESC LIMIT 1),
        'lastDelivery', (
            SELECT jsonb_build_object('at', checked_at, 'created', notifications_created)
            FROM netlore_jobs.health_check WHERE notifications_created IS NOT NULL ORDER BY checked_at DESC LIMIT 1
        ),
        'workers', (SELECT coalesce(jsonb_agg(to_jsonb(w) ORDER BY w."lastSeenAt" DESC, w.id), '[]'::jsonb) FROM (
            SELECT worker_id AS id, last_seen_at AS "lastSeenAt", version, heartbeat_state AS state
            FROM netlore_jobs.worker_activity ORDER BY last_seen_at DESC, worker_id LIMIT 12
        ) w),
        'deadJobs', (SELECT coalesce(jsonb_agg(to_jsonb(j) ORDER BY j."finishedAt" DESC, j.id), '[]'::jsonb) FROM (
            SELECT id, kind, attempts, max_attempts AS "maxAttempts", last_error_code AS "errorCode", finished_at AS "finishedAt"
            FROM netlore_jobs.job WHERE state = 'dead' ORDER BY finished_at DESC, id LIMIT 20
        ) j),
        'recentJobs', (SELECT coalesce(jsonb_agg(to_jsonb(j) ORDER BY j."queuedAt" DESC, j.id), '[]'::jsonb) FROM (
            SELECT id, kind, CASE WHEN state = 'running' AND lease_expires_at <= measured_at THEN 'expired' ELSE state END AS state,
                enqueued_at AS "queuedAt", run_at AS "runAt"
            FROM netlore_jobs.job ORDER BY enqueued_at DESC, id LIMIT 12
        ) j)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.retry_dead_job(p_session text, p_id uuid, p_finished_at timestamptz) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    actor record;
    target netlore_jobs.job%ROWTYPE;
    retried_at timestamptz;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner', 'admin') THEN RETURN 'denied'; END IF;

    SELECT * INTO target FROM netlore_jobs.job WHERE id = p_id;
    IF NOT FOUND OR target.state <> 'dead' OR target.finished_at IS DISTINCT FROM p_finished_at THEN RETURN 'changed'; END IF;
    IF target.kind = 'observe_resource' THEN
        PERFORM 1 FROM netlore_jobs.monitor_dispatch WHERE singleton FOR UPDATE;
    ELSE
        PERFORM 1 FROM netlore_jobs.recurring_task WHERE key = 'recover_expired_leases' FOR UPDATE;
    END IF;

    SELECT * INTO target FROM netlore_jobs.job WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR target.state <> 'dead' OR target.finished_at IS DISTINCT FROM p_finished_at THEN RETURN 'changed'; END IF;
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner', 'admin') THEN RETURN 'denied'; END IF;
    retried_at := clock_timestamp();

    IF target.kind = 'observe_resource' THEN
        IF NOT netlore_jobs.monitor_ready() THEN RETURN 'disabled'; END IF;
        IF NOT EXISTS (
            SELECT FROM public.directory_resource r JOIN netlore_jobs.monitor_permission p ON p.resource_id = r.id AND p.revision = r.revision
            WHERE r.id = target.resource_id AND r.revision = target.resource_revision
                AND r.host = target.monitor_host AND p.expires_at > retried_at
        ) THEN RETURN 'unapproved'; END IF;
        IF EXISTS (
            SELECT FROM netlore_jobs.job j WHERE j.kind = 'observe_resource' AND j.monitor_host = target.monitor_host
                AND (j.state IN ('queued', 'running') OR greatest(j.enqueued_at, j.finished_at) > retried_at - interval '15 minutes')
        ) THEN RETURN 'limited'; END IF;
    ELSIF EXISTS (
        SELECT FROM netlore_jobs.job j WHERE j.kind = target.kind
            AND (j.state = 'queued' OR (j.state = 'running' AND j.lease_expires_at > retried_at))
    ) THEN RETURN 'limited';
    END IF;

    UPDATE netlore_jobs.job SET state = 'queued', attempts = 0, last_error_code = NULL, finished_at = NULL,
        enqueued_at = retried_at, run_at = retried_at WHERE id = p_id;
    INSERT INTO public.audit_event(actor_id, action, target_type, target_id, value, request_id, reason_code)
    VALUES (actor.user_id, 'job.retry', 'job', p_id::text, 'queued', gen_random_uuid(), 'staff_request');
    RETURN 'queued';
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
            'document', netlore_archive.document(r.entry_id,r.revision_no))
            FROM netlore_archive.archive_revision r WHERE r.entry_id = e.id
                AND (p_revision IS NULL OR r.revision_no = p_revision) ORDER BY r.revision_no DESC LIMIT 1))
        FROM netlore_archive.archive_entry e WHERE e.slug = p_slug);
END;
$$;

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
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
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

CREATE OR REPLACE FUNCTION public.decide_archive(p_session text, p_slug text, p_revision integer, p_decision text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target netlore_archive.archive_entry%ROWTYPE;
DECLARE proposed netlore_archive.archive_revision%ROWTYPE;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin','editor') THEN RETURN 'denied'; END IF;
    IF p_decision IS NULL OR p_decision NOT IN ('publish','reject','hide') THEN RETURN 'invalid'; END IF;
    IF p_decision = 'hide' AND actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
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

CREATE OR REPLACE FUNCTION public.publish_archive_counts(p_session text, p_slug text, p_revision integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE outcome text;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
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

CREATE OR REPLACE FUNCTION public.withdraw_archive_counts(p_session text, p_slug text, p_revision integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target netlore_archive.archive_entry%ROWTYPE;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;

    SELECT * INTO target FROM netlore_archive.archive_entry e WHERE e.slug = p_slug FOR UPDATE;
    IF NOT FOUND OR target.state <> 'published' OR target.kind <> 'ratio'
        OR target.current_revision_no IS DISTINCT FROM p_revision THEN RETURN 'conflict'; END IF;

    UPDATE netlore_archive.ratio_detail SET counts_public = false
    WHERE entry_id = target.id AND revision_no = p_revision AND counts_public;
    IF NOT FOUND THEN RETURN 'counts_unavailable'; END IF;

    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
    VALUES (actor.user_id,'archive.hide_counts','archive',target.id::text,p_revision::text,gen_random_uuid(),'staff_request');
    RETURN 'ok';
END;
$$;

CREATE OR REPLACE FUNCTION public.fandom_management_access(p_session text, p_slug text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT CASE WHEN p.staff_role IN ('owner','admin','editor') THEN 'staff'
        WHEN EXISTS (SELECT FROM netlore_fandom.moderator m WHERE m.community_id=c.id AND m.user_id=p.user_id) THEN 'assigned' END
    FROM public.platform_context(p_session) p JOIN netlore_fandom.community c ON c.slug=p_slug;
$$;

CREATE OR REPLACE FUNCTION public.list_fandom_management(p_session text,p_query text,p_state text,p_category text,p_after text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    WITH allowed AS (
        SELECT 1 FROM public.platform_context(p_session)
        WHERE staff_role IN ('owner','admin','editor')
    ), matched AS MATERIALIZED (
        SELECT c.slug,c.state,c.updated_at AS "updatedAt",r.title,k.name AS category,
            jsonb_build_object('accent',r.accent,'banner',r.banner,'icon',r.icon,'pattern',r.pattern) AS appearance
        FROM allowed CROSS JOIN netlore_fandom.community c
        JOIN netlore_fandom.revision r ON (r.community_id,r.number)=(c.id,c.head)
        JOIN netlore_fandom.category k ON k.slug=r.category
        WHERE (p_state IS NULL OR c.state=p_state) AND (p_category IS NULL OR r.category=p_category)
            AND (coalesce(p_query,'')='' OR strpos(lower(r.title),lower(p_query))>0 OR strpos(c.slug,lower(p_query))>0)
    )
    SELECT jsonb_build_object('count',(SELECT count(*) FROM matched),'rows',coalesce((
        SELECT jsonb_agg(to_jsonb(i) ORDER BY i.slug) FROM (
            SELECT * FROM matched WHERE p_after IS NULL OR slug>p_after ORDER BY slug LIMIT 26
        ) i),'[]')) FROM allowed;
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

CREATE OR REPLACE FUNCTION public.add_fandom_tag_alias(p_session text, p_tag text, p_name text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE lookup text := lower(normalize(regexp_replace(p_name, ' +', ' ', 'g'), NFC));
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR coalesce(actor.staff_role,'') NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    LOCK TABLE netlore_fandom.category IN SHARE ROW EXCLUSIVE MODE;
    IF EXISTS (SELECT FROM netlore_fandom.tag WHERE lower(normalize(regexp_replace(name, ' +', ' ', 'g'), NFC)) = lookup) THEN RETURN 'duplicate'; END IF;
    IF (SELECT count(*) FROM netlore_fandom.tag_alias WHERE tag=p_tag) >= 8 THEN RETURN 'limit'; END IF;
    INSERT INTO netlore_fandom.tag_alias (name,tag) VALUES (p_name,p_tag) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
        IF EXISTS (SELECT FROM netlore_fandom.tag_alias WHERE tag=p_tag AND lower(regexp_replace(name,' +',' ','g'))=lookup) THEN
            RETURN 'unchanged';
        END IF;
        RETURN 'duplicate';
    END IF;
    INSERT INTO public.audit_event (actor_id,action,target_type,target_id,value,request_id,reason_code)
        VALUES (actor.user_id,'fandom.change','fandom',p_tag,'tag_alias',gen_random_uuid(),'staff_request');
    RETURN 'ok';
EXCEPTION WHEN foreign_key_violation OR check_violation OR not_null_violation THEN RETURN 'invalid';
END;
$$;

CREATE OR REPLACE FUNCTION public.fandom_import_directory(p_session text, p_kind text, p_slug text, p_reference text, p_create boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE result jsonb;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR coalesce(actor.staff_role,'') NOT IN ('owner','admin') THEN
        RETURN jsonb_build_object('state','denied');
    END IF;
    IF NOT p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR char_length(p_slug)>80 THEN RETURN jsonb_build_object('state','invalid'); END IF;
    IF p_kind='category' THEN
        IF p_reference IS NULL OR char_length(p_reference) NOT BETWEEN 1 AND 60 OR p_reference !~ '[[:alnum:]]'
            OR p_reference !~ '^[a-zA-Z0-9 &()-]+$' THEN RETURN jsonb_build_object('state','invalid'); END IF;
        IF p_create THEN
            LOCK TABLE public.category IN SHARE ROW EXCLUSIVE MODE;
        END IF;
        SELECT jsonb_build_object('state',CASE WHEN slug=p_slug AND lower(name)=lower(p_reference) THEN 'existing' ELSE 'conflict' END,'slug',slug)
        INTO result FROM public.category WHERE slug=p_slug OR lower(name)=lower(p_reference)
        ORDER BY (slug=p_slug) DESC, slug LIMIT 1;
        IF FOUND OR NOT p_create THEN RETURN coalesce(result,jsonb_build_object('state','missing')); END IF;
        INSERT INTO public.category(slug,name) VALUES(p_slug,p_reference);
        INSERT INTO public.audit_event (actor_id,action,target_type,target_id,value,request_id,reason_code)
            VALUES(actor.user_id,'fandom.change','fandom',p_slug,'directory_category',gen_random_uuid(),'staff_request');
        RETURN jsonb_build_object('state','created','slug',p_slug);
    ELSIF p_kind='tag_alias' AND NOT p_create THEN
        IF EXISTS (SELECT FROM netlore_fandom.tag WHERE
            lower(normalize(regexp_replace(name,' +',' ','g'),NFC))=lower(regexp_replace(p_reference,' +',' ','g'))) THEN
            RETURN jsonb_build_object('state','conflict');
        END IF;
        SELECT jsonb_build_object('state',CASE WHEN tag=p_slug THEN 'existing' ELSE 'conflict' END)
            INTO result FROM netlore_fandom.tag_alias
            WHERE lower(regexp_replace(name,' +',' ','g'))=lower(regexp_replace(p_reference,' +',' ','g'));
        RETURN coalesce(result,jsonb_build_object('state','missing'));
    ELSIF p_kind='resource' AND NOT p_create THEN
        -- A matched canonical URL is reusable even when the directory chose a different slug.
        SELECT jsonb_build_object('slug',r.slug,'state',CASE WHEN r.canonical_url<>p_reference THEN 'conflict'
            WHEN d.id IS NOT NULL THEN 'published' ELSE 'reserved' END)
        INTO result FROM public.resource r LEFT JOIN public.directory_resource d ON d.id=r.id
        WHERE r.slug=p_slug OR r.canonical_url=p_reference ORDER BY (r.slug=p_slug) DESC, r.slug LIMIT 1;
        IF FOUND THEN RETURN result; END IF;
        SELECT jsonb_build_object('slug',v.payload->>'slug','state',CASE WHEN v.payload->>'canonicalUrl'=p_reference THEN 'pending' ELSE 'conflict' END)
        INTO result FROM public.resource_submission v WHERE v.state='pending'
            AND (v.payload->>'slug'=p_slug OR v.payload->>'canonicalUrl'=p_reference)
        ORDER BY (v.payload->>'slug'=p_slug) DESC,v.created_at,v.id LIMIT 1;
        RETURN coalesce(result,jsonb_build_object('state','missing'));
    END IF;
    RETURN jsonb_build_object('state','invalid');
END;
$$;
