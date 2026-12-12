-- Keep publication explanations and private editorial notes with the existing append-only audit event.
ALTER TABLE public.audit_event ADD COLUMN publication_reason text,
    ADD COLUMN editorial_note text CHECK (editorial_note IS NULL OR
        (char_length(editorial_note) BETWEEN 1 AND 500 AND publication_reason IS NOT NULL));

CREATE FUNCTION public.clean_editorial_note(p_note text) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog,pg_temp AS $$
    SELECT nullif(regexp_replace(p_note,'^[[:space:]]+|[[:space:]]+$','','g'),'');
$$;

CREATE FUNCTION public.editorial_publication_reason(p_initial boolean) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog,pg_temp AS $$
    SELECT CASE WHEN p_initial THEN 'Initial publication by authorized staff.'
        ELSE 'Revision published by authorized staff.' END;
$$;
REVOKE ALL ON FUNCTION public.clean_editorial_note(text),public.editorial_publication_reason(boolean) FROM PUBLIC,netlore_runtime;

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
    IF p_decision <> 'approve' AND proposal.proposer_id = actor.user_id THEN RETURN 'self_review'; END IF;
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
DECLARE publication_reason text;
DECLARE publication_note text;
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
            publication_note := public.clean_editorial_note(p->>'publicationNote');
            IF char_length(publication_note)>500 THEN RETURN 'invalid'; END IF;
            publication_reason := public.editorial_publication_reason(target.current_no IS NULL);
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
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code,publication_reason,editorial_note)
        VALUES (actor.user_id,'fandom.change','fandom',detail,p_operation,gen_random_uuid(),'staff_request',publication_reason,publication_note);
    RETURN 'ok';
EXCEPTION
    WHEN unique_violation THEN RETURN 'duplicate';
    WHEN check_violation OR foreign_key_violation OR not_null_violation OR invalid_text_representation OR invalid_parameter_value THEN RETURN 'invalid';
END;
$$;

CREATE OR REPLACE FUNCTION public.creator_mutate(p_session text,p_operation text,p_slug text,p_head integer,p jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE c netlore_creator.creator%ROWTYPE;
DECLARE item jsonb;
DECLARE target uuid;
DECLARE publication_reason text;
DECLARE publication_note text;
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
        publication_note := public.clean_editorial_note(p->>'publicationNote');
        IF char_length(publication_note)>500 THEN RETURN 'invalid'; END IF;
        publication_reason := public.editorial_publication_reason(c.current_no IS NULL);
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
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code,publication_reason,editorial_note)
        VALUES(actor.user_id,'creator.change','creator',p_slug,p_operation,gen_random_uuid(),'staff_request',publication_reason,publication_note);
    RETURN 'ok';
EXCEPTION WHEN unique_violation THEN RETURN 'duplicate';
    WHEN check_violation OR foreign_key_violation OR not_null_violation OR data_exception THEN RETURN 'invalid';
END $$;

CREATE OR REPLACE FUNCTION public.starter_pack_mutate(p_session text,p_operation text,p_slug text,p_head integer,payload jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE target_pack netlore_pack.pack%ROWTYPE;
DECLARE revision netlore_pack.revision%ROWTYPE;
DECLARE fandom uuid;
DECLARE inserted integer;
DECLARE publication_reason text;
DECLARE publication_note text;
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
        publication_note := public.clean_editorial_note(payload->>'publicationNote');
        IF char_length(publication_note)>500 THEN RETURN 'invalid'; END IF;
        publication_reason := public.editorial_publication_reason(target_pack.current_no IS NULL);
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
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code,publication_reason,editorial_note)
        VALUES(actor.user_id,'starter_pack.change','starter_pack',p_slug,p_operation,gen_random_uuid(),'staff_request',publication_reason,publication_note);
    RETURN 'ok';
EXCEPTION WHEN unique_violation THEN RETURN 'duplicate';
    WHEN check_violation OR foreign_key_violation OR not_null_violation OR data_exception THEN RETURN 'invalid';
END $$;

CREATE FUNCTION public.decide_archive(p_session text, p_slug text, p_revision integer, p_decision text, p_note text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target netlore_archive.archive_entry%ROWTYPE;
DECLARE proposed netlore_archive.archive_revision%ROWTYPE;
DECLARE publication_reason text;
DECLARE publication_note text;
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
        IF p_decision = 'publish' THEN
            IF proposed.base_revision_no IS DISTINCT FROM target.current_revision_no THEN RETURN 'conflict'; END IF;
            publication_note := public.clean_editorial_note(p_note);
            IF char_length(publication_note)>500 THEN RETURN 'invalid'; END IF;
            publication_reason := public.editorial_publication_reason(target.current_revision_no IS NULL);
        END IF;
        UPDATE netlore_archive.archive_revision SET state = CASE WHEN p_decision = 'publish' THEN 'published' ELSE 'rejected' END,
            reviewer_id = actor.user_id, decided_at = clock_timestamp() WHERE (entry_id,revision_no) = (target.id,p_revision);
        IF p_decision = 'publish' THEN
            UPDATE netlore_archive.archive_entry SET state = 'published', current_revision_no = p_revision, updated_at = clock_timestamp() WHERE id = target.id;
        END IF;
    END IF;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code,publication_reason,editorial_note)
    VALUES (actor.user_id,'archive.' || p_decision,'archive',target.id::text,p_revision::text,gen_random_uuid(),'staff_request',publication_reason,publication_note);
    RETURN 'ok';
END;
$$;

CREATE OR REPLACE FUNCTION public.decide_archive(p_session text,p_slug text,p_revision integer,p_decision text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT public.decide_archive(p_session,p_slug,p_revision,p_decision,NULL);
$$;

CREATE FUNCTION public.publish_archive_counts(p_session text, p_slug text, p_revision integer, p_note text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE outcome text;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    outcome := public.decide_archive(p_session,p_slug,p_revision,'publish',p_note);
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

CREATE OR REPLACE FUNCTION public.publish_archive_counts(p_session text,p_slug text,p_revision integer)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT public.publish_archive_counts(p_session,p_slug,p_revision,NULL);
$$;
REVOKE ALL ON FUNCTION public.decide_archive(text,text,integer,text,text),public.publish_archive_counts(text,text,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.decide_archive(text,text,integer,text,text),public.publish_archive_counts(text,text,integer,text) TO netlore_runtime;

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
            SELECT a.id::text AS id, a.action, a.target_type, a.reason_code, a.occurred_at, a.value, a.publication_reason, a.editorial_note,
                CASE WHEN a.target_type = 'role' THEN u.handle ELSE a.target_id END AS target
            FROM public.audit_event a LEFT JOIN public.app_user u ON a.target_type = 'role' AND a.target_id = u.id
            ORDER BY a.id DESC LIMIT 30
        ) e), '[]'::jsonb),
        'registrationEnabled', (SELECT enabled FROM public.feature_flag WHERE key = 'local_registration')
    );
END;
$$;
