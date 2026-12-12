CREATE SCHEMA netlore_moderation;
REVOKE ALL ON SCHEMA netlore_moderation FROM PUBLIC, netlore_runtime;

ALTER TABLE public.resource_report
    ALTER COLUMN resource_id DROP NOT NULL,
    DROP CONSTRAINT resource_report_reason_code_check,
    ADD CHECK (reason_code IN ('broken_link','incorrect_claim','unsafe','other','misattribution','inappropriate','appeal')),
    ADD COLUMN fandom_id uuid REFERENCES netlore_fandom.community(id),
    ADD COLUMN creator_id uuid REFERENCES netlore_creator.creator(id),
    ADD COLUMN pack_id uuid REFERENCES netlore_pack.pack(id),
    ADD COLUMN archive_id uuid REFERENCES netlore_archive.archive_entry(id),
    ADD COLUMN scope_id uuid REFERENCES netlore_fandom.community(id),
    ADD COLUMN evidence text CHECK (octet_length(evidence)<=2048
        AND evidence ~ '^https://([a-z0-9-]+\.)+[a-z][a-z0-9-]+(/[^[:space:]?#]*)?$'
        AND evidence !~ '^https://[^/]+\.(local|internal|test|invalid|example|localhost|onion|home\.arpa)(/|$)'
        AND strpos(evidence,chr(92))=0),
    ADD COLUMN assigned_to text REFERENCES public.app_user(id) ON DELETE SET NULL,
    ADD COLUMN former_report uuid UNIQUE REFERENCES public.resource_report(id),
    ADD COLUMN affected_author text REFERENCES public.app_user(id) ON DELETE SET NULL,
    ADD COLUMN reported_revision integer CHECK (reported_revision>0),
    ADD COLUMN withdrawn_head integer CHECK (withdrawn_head>=reported_revision),
    ADD COLUMN correction_note text CHECK (char_length(btrim(correction_note)) BETWEEN 1 AND 500),
    ADD COLUMN decision_note text CHECK (char_length(btrim(decision_note)) BETWEEN 1 AND 500),
    ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version>0),
    ADD COLUMN dedupe boolean NOT NULL DEFAULT false,
    ADD COLUMN kind text GENERATED ALWAYS AS (CASE WHEN resource_id IS NOT NULL THEN 'resource'
        WHEN fandom_id IS NOT NULL THEN 'fandom' WHEN creator_id IS NOT NULL THEN 'creator'
        WHEN pack_id IS NOT NULL THEN 'pack' ELSE 'archive' END) STORED,
    ADD COLUMN target_id uuid GENERATED ALWAYS AS (coalesce(resource_id,fandom_id,creator_id,pack_id,archive_id)) STORED,
    ADD CHECK (num_nonnulls(resource_id,fandom_id,creator_id,pack_id,archive_id)=1),
    ADD CHECK ((reason_code='appeal')=(former_report IS NOT NULL)),
    ADD CHECK (reporter_id IS NULL OR assigned_to IS DISTINCT FROM reporter_id);
ALTER TABLE public.resource_report ALTER COLUMN dedupe SET DEFAULT true;
CREATE UNIQUE INDEX community_report_open_unique ON public.resource_report(reporter_id,kind,target_id,scope_id) NULLS NOT DISTINCT
    WHERE dedupe AND former_report IS NULL AND state='open' AND reporter_id IS NOT NULL;
CREATE INDEX community_report_scope_queue ON public.resource_report(scope_id,state,created_at DESC,id DESC);
CREATE INDEX community_report_owner ON public.resource_report(reporter_id,created_at DESC,id DESC);
CREATE INDEX community_report_affected ON public.resource_report(affected_author,created_at DESC,id DESC);

DO $$
DECLARE prior text;
BEGIN
    SELECT substring(pg_get_constraintdef(oid) FROM 7) INTO STRICT prior FROM pg_constraint
        WHERE conrelid='public.audit_event'::regclass AND conname='audit_event_target_action_check';
    ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check;
    EXECUTE 'ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK (' || prior ||
        ' OR (target_type=''report'' AND action=''community.report'' AND value IN
          (''claim'',''assign'',''release'',''correction'',''resolved'',''dismissed'',''withdraw'',''restore'',''appeal'') AND reason_code=''staff_request''))';
END $$;
CREATE INDEX community_report_audit ON public.audit_event(target_id,occurred_at,id) WHERE target_type='report';

-- A case may retain its original scope and revision after the public relation disappears.
CREATE VIEW netlore_moderation.targets AS
    SELECT 'resource'::text AS kind,r.id,r.slug, r.current_revision_no AS revision,r.current_revision_no AS head,r.state,
        v.author_id AS author, NULL::uuid AS fandom FROM public.resource r
        LEFT JOIN public.resource_revision v ON (v.resource_id,v.revision_no)=(r.id,r.current_revision_no)
    UNION ALL SELECT 'fandom',c.id,c.slug,c.current_no,c.head,c.state,v.author_id,c.id
        FROM netlore_fandom.community c LEFT JOIN netlore_fandom.revision v ON (v.community_id,v.number)=(c.id,c.current_no)
    UNION ALL SELECT 'creator',c.id,c.slug,c.current_no,c.head,c.state,v.author_id,NULL
        FROM netlore_creator.creator c LEFT JOIN netlore_creator.revision v ON (v.creator_id,v.number)=(c.id,c.current_no)
    UNION ALL SELECT 'pack',p.id,p.slug,p.current_no,p.head,p.state,v.author_id,v.fandom_id
        FROM netlore_pack.pack p LEFT JOIN netlore_pack.revision v ON (v.pack_id,v.number)=(p.id,p.current_no)
    UNION ALL SELECT 'archive',a.id,a.slug,a.current_revision_no,a.current_revision_no,a.state,v.author_id,NULL
        FROM netlore_archive.archive_entry a LEFT JOIN netlore_archive.archive_revision v ON (v.entry_id,v.revision_no)=(a.id,a.current_revision_no);
CREATE VIEW netlore_moderation.published AS
    SELECT kind,id,slug,title FROM netlore_pack.records
    UNION ALL SELECT 'pack',p.id,c.slug,c.title FROM public.starter_pack_catalog c JOIN netlore_pack.pack p ON p.slug=c.slug;

CREATE VIEW netlore_moderation.contexts AS
    SELECT 'fandom'::text AS kind,f.slug AS slug,f.id AS scope_id,f.slug AS fandom,f.title FROM public.fandom_catalog f
    UNION ALL SELECT 'pack',p.slug,f.id,f.slug,f.title FROM public.starter_pack_catalog p JOIN public.fandom_catalog f ON f.slug=p.fandom
    UNION ALL SELECT 'creator',c.slug,f.id,f.slug,f.title FROM public.creator_catalog c CROSS JOIN LATERAL unnest(c.links) l
        JOIN public.fandom_catalog f ON f.slug=l->>'slug' WHERE l->>'kind'='fandom'
    UNION ALL SELECT 'resource',r.slug,f.id,f.slug,f.title FROM public.fandom_resources r
        JOIN public.fandom_catalog f ON f.slug=r.fandom WHERE NOT r.spoiler
    UNION ALL SELECT 'archive',a.slug,f.id,f.slug,f.title FROM public.fandom_archive a
        JOIN public.fandom_catalog f ON f.slug=a.fandom WHERE NOT a.spoiler;
CREATE VIEW public.community_report_contexts WITH (security_barrier=true) AS
    SELECT kind,slug,fandom,title FROM netlore_moderation.contexts;
GRANT SELECT ON public.community_report_contexts TO netlore_runtime;

CREATE FUNCTION public.submit_community_report(p_session text,p_kind text,p_slug text,p_fandom text,p_reason text,p_details text,p_evidence text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE target record;
DECLARE scope uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF NOT (p_reason IN ('broken_link','incorrect_claim','unsafe','other','misattribution','inappropriate')
        AND char_length(p_details)<=1000) IS TRUE THEN RETURN 'invalid'; END IF;
    SELECT t.* INTO target FROM netlore_moderation.published p JOIN netlore_moderation.targets t USING(kind,id,slug)
        WHERE p.kind=p_kind AND p.slug=p_slug;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF p_fandom IS NOT NULL THEN
        SELECT scope_id INTO scope FROM netlore_moderation.contexts WHERE kind=p_kind AND slug=p_slug AND fandom=p_fandom;
        IF NOT FOUND THEN RETURN 'invalid'; END IF;
    ELSIF p_kind IN ('fandom','pack') THEN scope:=target.fandom;
    END IF;
    IF NOT public.editorial_limit(actor.user_id,'report') THEN RETURN 'rate_limited'; END IF;
    IF EXISTS (SELECT FROM public.resource_report r WHERE r.reporter_id=actor.user_id AND r.kind=p_kind AND r.target_id=target.id
        AND r.scope_id IS NOT DISTINCT FROM scope AND r.state='open' AND r.former_report IS NULL) THEN RETURN 'duplicate'; END IF;
    INSERT INTO public.resource_report(reporter_id,reason_code,details,evidence,scope_id,reported_revision,
        resource_id,fandom_id,creator_id,pack_id,archive_id)
    VALUES(actor.user_id,p_reason,p_details,p_evidence,scope,target.revision,
        CASE WHEN p_kind='resource' THEN target.id END,CASE WHEN p_kind='fandom' THEN target.id END,
        CASE WHEN p_kind='creator' THEN target.id END,CASE WHEN p_kind='pack' THEN target.id END,CASE WHEN p_kind='archive' THEN target.id END);
    RETURN 'ok';
EXCEPTION WHEN unique_violation THEN RETURN 'duplicate';
    WHEN check_violation OR not_null_violation OR foreign_key_violation THEN RETURN 'invalid';
END $$;

ALTER FUNCTION public.editorial_public_action(text,text,text,integer,text,text) RENAME TO editorial_vote_legacy;
REVOKE ALL ON FUNCTION public.editorial_vote_legacy(text,text,text,integer,text,text) FROM PUBLIC, netlore_runtime;
CREATE FUNCTION public.editorial_public_action(p_session text,p_slug text,p_action text,p_value integer,p_reason text,p_details text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT CASE WHEN p_action='report' THEN public.submit_community_report(p_session,'resource',p_slug,NULL,p_reason,p_details,NULL)
        WHEN p_action='vote' THEN public.editorial_vote_legacy(p_session,p_slug,p_action,p_value,p_reason,p_details)
        ELSE 'invalid' END;
$$;

CREATE FUNCTION netlore_moderation.can_review(p_user text,p_role text,p_scope uuid,p_appeal boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
    SELECT p_role IN ('owner','admin') OR (NOT p_appeal AND (p_role='moderator' OR EXISTS (
        SELECT FROM netlore_fandom.moderator WHERE user_id=p_user AND community_id=p_scope)));
$$;

CREATE FUNCTION public.community_report_queue(p_session text,p_scoped boolean,p_state text,p_kind text,p_fandom text,p_assignment text,p_after uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE global_staff boolean;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR p_scoped IS NULL THEN RETURN NULL; END IF;
    global_staff := actor.staff_role IN ('owner','admin','moderator');
    IF (NOT p_scoped AND NOT global_staff) OR (p_scoped AND NOT EXISTS (
        SELECT FROM netlore_fandom.moderator WHERE user_id=actor.user_id)) THEN RETURN NULL; END IF;
    RETURN (WITH eligible AS NOT MATERIALIZED (
        SELECT r.*,CASE WHEN r.state='open' AND r.correction_note IS NOT NULL THEN 'correction'
            WHEN r.withdrawn_head IS NOT NULL THEN 'withdrawn' ELSE r.state END AS display_state
        FROM public.resource_report r WHERE netlore_moderation.can_review(actor.user_id,actor.staff_role,r.scope_id,r.former_report IS NOT NULL)
          AND (NOT p_scoped OR (r.former_report IS NULL AND EXISTS (
              SELECT FROM netlore_fandom.moderator WHERE user_id=actor.user_id AND community_id=r.scope_id)))
    ), page AS (
        SELECT r.* FROM eligible r LEFT JOIN netlore_fandom.community f ON f.id=r.scope_id
        WHERE (p_state IS NULL OR r.display_state=p_state) AND (p_kind IS NULL OR r.kind=p_kind)
          AND (p_fandom IS NULL OR f.slug=p_fandom)
          AND (p_assignment IS NULL OR (p_assignment='mine' AND r.assigned_to=actor.user_id)
               OR (p_assignment='unassigned' AND r.assigned_to IS NULL))
          AND (p_after IS NULL OR (r.created_at,r.id)<(SELECT created_at,id FROM eligible WHERE id=p_after))
        ORDER BY r.created_at DESC,r.id DESC LIMIT 26
    ) SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,'slug',t.slug,'title',p.title,
        'fandom',f.slug,'reason',r.reason_code,'details',r.details,'evidence',r.evidence,'version',r.version,
        'createdAt',r.created_at,'state',r.display_state,'assignee',u.handle,'mine',coalesce(r.assigned_to=actor.user_id,false),
        'canAct',r.state='open' AND r.reporter_id IS DISTINCT FROM actor.user_id AND prev.reviewed_by IS DISTINCT FROM actor.user_id,
        'canAssign',NOT p_scoped AND actor.staff_role IN ('owner','admin'),
        'canWithdraw',NOT p_scoped AND actor.staff_role IN ('owner','admin') AND r.kind<>'resource'
          AND r.former_report IS NULL AND p.id IS NOT NULL AND t.revision=r.reported_revision,
        'previous',r.former_report,'correction',r.correction_note,'decision',r.decision_note,
        'history',coalesce((SELECT jsonb_agg(jsonb_build_object('action',a.value,'at',a.occurred_at,'actor',staff.handle)
            ORDER BY a.occurred_at,a.id) FROM public.audit_event a LEFT JOIN public.app_user staff ON staff.id=a.actor_id
            WHERE a.target_type='report' AND a.target_id=r.id::text),'[]'))
        ORDER BY r.created_at DESC,r.id DESC),'[]')
    FROM page r JOIN netlore_moderation.targets t ON (t.kind,t.id)=(r.kind,r.target_id)
    LEFT JOIN netlore_moderation.published p ON (p.kind,p.id)=(r.kind,r.target_id)
    LEFT JOIN netlore_fandom.community f ON f.id=r.scope_id LEFT JOIN public.app_user u ON u.id=r.assigned_to
    LEFT JOIN public.resource_report prev ON prev.id=r.former_report);
END $$;

CREATE FUNCTION netlore_moderation.withdraw(p_session text,p_kind text,p_id uuid,p_revision integer)
RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE target record;
DECLARE outcome text;
BEGIN
    CASE p_kind
    WHEN 'fandom' THEN PERFORM 1 FROM netlore_fandom.community WHERE id=p_id FOR UPDATE;
    WHEN 'creator' THEN PERFORM 1 FROM netlore_creator.creator WHERE id=p_id FOR UPDATE;
    WHEN 'pack' THEN PERFORM 1 FROM netlore_pack.pack WHERE id=p_id FOR UPDATE;
    WHEN 'archive' THEN PERFORM 1 FROM netlore_archive.archive_entry WHERE id=p_id FOR UPDATE;
    ELSE RETURN NULL;
    END CASE;
    SELECT * INTO target FROM netlore_moderation.targets WHERE kind=p_kind AND id=p_id;
    IF target.state<>'published' OR target.revision IS DISTINCT FROM p_revision OR NOT EXISTS (
        SELECT FROM netlore_moderation.published WHERE kind=p_kind AND id=p_id) THEN RETURN NULL; END IF;
    outcome := CASE p_kind
      WHEN 'fandom' THEN public.fandom_mutate(p_session,'withdraw',target.slug,target.head,'{}')
      WHEN 'creator' THEN public.creator_mutate(p_session,'withdraw',target.slug,target.head,'{}')
      WHEN 'pack' THEN public.starter_pack_mutate(p_session,'withdraw',target.slug,target.head,jsonb_build_object('current',p_revision))
      WHEN 'archive' THEN public.decide_archive(p_session,target.slug,p_revision,'hide') END;
    RETURN CASE WHEN outcome='ok' THEN target.head END;
END $$;

CREATE FUNCTION netlore_moderation.restore(p_kind text,p_id uuid,p_revision integer,p_head integer)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
    CASE p_kind
    WHEN 'fandom' THEN UPDATE netlore_fandom.community SET state='published',updated_at=clock_timestamp()
        WHERE id=p_id AND state='withdrawn' AND (current_no,head)=(p_revision,p_head);
    WHEN 'creator' THEN UPDATE netlore_creator.creator SET state='published'
        WHERE id=p_id AND state='withdrawn' AND (current_no,head)=(p_revision,p_head);
    WHEN 'pack' THEN UPDATE netlore_pack.pack p SET state='published'
        WHERE p.id=p_id AND p.state='withdrawn' AND (p.current_no,p.head)=(p_revision,p_head)
          AND EXISTS (SELECT FROM netlore_pack.revision v WHERE (v.pack_id,v.number)=(p.id,p.current_no)
            AND (v.fandom_id IS NULL OR EXISTS(SELECT FROM public.fandom_catalog WHERE id=v.fandom_id)))
          AND NOT EXISTS (SELECT FROM netlore_pack.item i LEFT JOIN netlore_pack.visible_item v USING(pack_id,number,position)
            WHERE (i.pack_id,i.number)=(p.id,p.current_no) AND v.position IS NULL);
    WHEN 'archive' THEN UPDATE netlore_archive.archive_entry SET state='published',updated_at=clock_timestamp()
        WHERE id=p_id AND state='hidden' AND current_revision_no=p_revision;
    ELSE RETURN false;
    END CASE;
    RETURN FOUND;
END $$;

CREATE FUNCTION netlore_moderation.decide(p_session text,p_id uuid,p_version integer,p_action text,p_assignee text,p_note text,p_legacy boolean)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE report public.resource_report%ROWTYPE;
DECLARE previous public.resource_report%ROWTYPE;
DECLARE assignee text;
DECLARE manager boolean;
DECLARE hidden_head integer;
DECLARE author text;
DECLARE final_state text;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    manager:=actor.staff_role IN ('owner','admin');
    SELECT * INTO report FROM public.resource_report WHERE id=p_id FOR UPDATE;
    IF NOT FOUND OR NOT netlore_moderation.can_review(actor.user_id,actor.staff_role,report.scope_id,report.former_report IS NOT NULL)
        OR (p_legacy AND (actor.staff_role NOT IN ('owner','admin','moderator') OR report.kind<>'resource' OR report.scope_id IS NOT NULL))
        THEN RETURN 'denied'; END IF;
    IF actor.user_id=report.reporter_id THEN RETURN 'self_review'; END IF;
    IF report.state<>'open' OR (NOT p_legacy AND report.version IS DISTINCT FROM p_version) THEN RETURN 'conflict'; END IF;
    IF report.former_report IS NOT NULL THEN
        SELECT * INTO previous FROM public.resource_report WHERE id=report.former_report;
        IF previous.reviewed_by=actor.user_id THEN RETURN 'self_review'; END IF;
        IF p_action NOT IN ('claim','assign','release','dismissed','restore') THEN RETURN 'invalid'; END IF;
    END IF;
    IF p_action IN ('claim','assign','release') THEN
        IF NOT manager AND (p_action='assign' OR (report.assigned_to IS NOT NULL AND report.assigned_to<>actor.user_id))
            THEN RETURN 'denied'; END IF;
        IF p_action='assign' THEN
            SELECT u.id INTO assignee FROM public.app_user u WHERE u.handle=p_assignee AND (
                EXISTS (SELECT FROM public.role_assignment a WHERE a.user_id=u.id AND a.role IN ('owner','admin'))
                OR (report.former_report IS NULL AND (
                    EXISTS (SELECT FROM public.role_assignment a WHERE a.user_id=u.id AND a.role='moderator')
                    OR EXISTS (SELECT FROM netlore_fandom.moderator m WHERE m.user_id=u.id AND m.community_id=report.scope_id))));
            IF NOT FOUND OR assignee=report.reporter_id OR assignee=previous.reviewed_by THEN RETURN 'invalid'; END IF;
        ELSIF p_action='claim' THEN assignee:=actor.user_id;
        END IF;
        IF report.assigned_to IS NOT DISTINCT FROM assignee THEN RETURN 'unchanged'; END IF;
        UPDATE public.resource_report SET assigned_to=assignee,version=version+1 WHERE id=p_id;
    ELSE
        IF NOT manager AND report.assigned_to IS NOT NULL AND report.assigned_to<>actor.user_id THEN RETURN 'denied'; END IF;
        IF p_action NOT IN ('correction','resolved','dismissed','withdraw','restore') OR p_action IS NULL
            OR (NOT p_legacy AND NOT (char_length(btrim(p_note)) BETWEEN 1 AND 500) IS TRUE) THEN RETURN 'invalid'; END IF;
        IF p_action='correction' THEN
            IF report.correction_note IS NOT NULL THEN RETURN 'conflict'; END IF;
            SELECT t.author INTO author FROM netlore_moderation.targets t
                JOIN netlore_moderation.published p USING(kind,id)
                WHERE (t.kind,t.id)=(report.kind,report.target_id) AND t.revision=report.reported_revision;
            UPDATE public.resource_report SET correction_note=btrim(p_note),affected_author=author,version=version+1 WHERE id=p_id;
        ELSE
            IF p_action='withdraw' THEN
                IF NOT manager OR report.kind='resource' THEN RETURN 'denied'; END IF;
                hidden_head:=netlore_moderation.withdraw(p_session,report.kind,report.target_id,report.reported_revision);
                IF hidden_head IS NULL THEN RETURN 'conflict'; END IF;
                SELECT t.author INTO author FROM netlore_moderation.targets t WHERE (t.kind,t.id)=(report.kind,report.target_id);
            ELSIF p_action='restore' THEN
                IF NOT manager OR report.former_report IS NULL THEN RETURN 'denied'; END IF;
                IF NOT netlore_moderation.restore(report.kind,report.target_id,previous.reported_revision,previous.withdrawn_head)
                    THEN RETURN 'conflict'; END IF;
            END IF;
            final_state:=CASE WHEN p_action='dismissed' THEN 'dismissed' ELSE 'resolved' END;
            UPDATE public.resource_report SET state=final_state,reviewed_by=actor.user_id,reviewed_at=clock_timestamp(),
                decision_note=btrim(p_note),affected_author=coalesce(author,affected_author),withdrawn_head=hidden_head,version=version+1 WHERE id=p_id;
        END IF;
    END IF;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
    VALUES (actor.user_id,CASE WHEN p_legacy THEN 'resource.report_review' ELSE 'community.report' END,
        'report',p_id::text,p_action,gen_random_uuid(),'staff_request');
    RETURN 'ok';
END $$;

CREATE FUNCTION public.decide_community_report(p_session text,p_id uuid,p_version integer,p_action text,p_assignee text,p_note text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT netlore_moderation.decide(p_session,p_id,p_version,p_action,p_assignee,p_note,false);
$$;
CREATE OR REPLACE FUNCTION public.editorial_report_review(p_session text,p_id uuid,p_outcome text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT CASE WHEN p_outcome IN ('resolved','dismissed')
        THEN netlore_moderation.decide(p_session,p_id,NULL,p_outcome,NULL,NULL,true) ELSE 'invalid' END;
$$;

CREATE FUNCTION public.appeal_community_report(p_session text,p_previous uuid,p_details text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE previous public.resource_report%ROWTYPE;
DECLARE new_id uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF NOT (char_length(btrim(p_details)) BETWEEN 1 AND 1000) IS TRUE THEN RETURN 'invalid'; END IF;
    SELECT * INTO previous FROM public.resource_report WHERE id=p_previous FOR UPDATE;
    IF NOT FOUND OR previous.affected_author IS DISTINCT FROM actor.user_id OR previous.withdrawn_head IS NULL THEN RETURN 'denied'; END IF;
    IF NOT public.editorial_limit(actor.user_id,'report') THEN RETURN 'rate_limited'; END IF;
    INSERT INTO public.resource_report(reporter_id,reason_code,details,former_report,reported_revision,
        fandom_id,creator_id,pack_id,archive_id,scope_id)
    VALUES(actor.user_id,'appeal',btrim(p_details),p_previous,previous.reported_revision,
        previous.fandom_id,previous.creator_id,previous.pack_id,previous.archive_id,previous.scope_id)
    ON CONFLICT(former_report) DO NOTHING RETURNING id INTO new_id;
    IF NOT FOUND THEN RETURN 'duplicate'; END IF;
    INSERT INTO public.audit_event(actor_id,action,target_type,target_id,value,request_id,reason_code)
        VALUES(actor.user_id,'community.report','report',new_id::text,'appeal',gen_random_uuid(),'staff_request');
    RETURN 'ok';
END $$;

CREATE FUNCTION public.own_community_reports(p_session text,p_after uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN NULL; END IF;
    RETURN (WITH visible AS NOT MATERIALIZED (
        SELECT * FROM public.resource_report WHERE reporter_id=actor.user_id OR affected_author=actor.user_id
    ) SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x."createdAt" DESC,x.id DESC),'[]') FROM (
        SELECT r.id,r.kind,t.slug,r.created_at AS "createdAt",
            CASE WHEN r.withdrawn_head IS NOT NULL THEN 'withdrawn'
                 WHEN r.state='open' AND r.correction_note IS NOT NULL THEN 'correction' ELSE r.state END AS state,
            r.former_report IS NOT NULL AS appeal,
            CASE WHEN r.reporter_id=actor.user_id THEN r.details END AS details,r.correction_note AS correction,r.decision_note AS decision,
            (r.affected_author=actor.user_id AND r.withdrawn_head IS NOT NULL
                AND NOT EXISTS (SELECT FROM public.resource_report a WHERE a.former_report=r.id)) AS "canAppeal"
        FROM visible r JOIN netlore_moderation.targets t ON (t.kind,t.id)=(r.kind,r.target_id)
        WHERE p_after IS NULL OR (r.created_at,r.id)<(SELECT created_at,id FROM visible WHERE id=p_after)
        ORDER BY r.created_at DESC,r.id DESC LIMIT 26
    ) x);
END $$;

REVOKE ALL ON FUNCTION public.submit_community_report(text,text,text,text,text,text,text),
    public.community_report_queue(text,boolean,text,text,text,text,uuid),public.decide_community_report(text,uuid,integer,text,text,text),
    public.appeal_community_report(text,uuid,text),public.own_community_reports(text,uuid),
    public.editorial_public_action(text,text,text,integer,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_community_report(text,text,text,text,text,text,text),
    public.community_report_queue(text,boolean,text,text,text,text,uuid),public.decide_community_report(text,uuid,integer,text,text,text),
    public.appeal_community_report(text,uuid,text),public.own_community_reports(text,uuid),
    public.editorial_public_action(text,text,text,integer,text,text) TO netlore_runtime;
