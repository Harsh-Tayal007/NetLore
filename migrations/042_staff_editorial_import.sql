CREATE TABLE public.staff_content_import (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    batch text NOT NULL CHECK (batch ~ '^initial-[a-f0-9]{12}$'),
    selection text NOT NULL CHECK (selection IN ('all','foundation','dependencies','taxonomy','resources',
        'fandoms','archive','creators','packs','associations','alternatives')),
    tx xid8 NOT NULL UNIQUE,
    batch_limit integer NOT NULL CHECK (batch_limit BETWEEN 1 AND 50),
    used integer NOT NULL DEFAULT 0 CHECK (used BETWEEN 0 AND batch_limit),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX staff_content_import_actor_time_idx ON public.staff_content_import (actor_id, created_at);
ALTER TABLE public.staff_content_import ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_content_import FORCE ROW LEVEL SECURITY;
CREATE POLICY staff_content_import_service ON public.staff_content_import TO netlore_migrator USING (true) WITH CHECK (true);
REVOKE ALL ON public.staff_content_import FROM PUBLIC, netlore_runtime;

ALTER TABLE public.resource_submission ADD COLUMN import_run_id uuid REFERENCES public.staff_content_import(id);

CREATE FUNCTION public.begin_staff_content_import(p_session text, p_batch text, p_selection text, p_limit integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE ticket uuid;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner','admin') THEN RETURN NULL; END IF;
    PERFORM pg_advisory_xact_lock(1432678297, 243940);
    IF EXISTS (SELECT FROM public.staff_content_import WHERE tx=pg_current_xact_id()) OR
        (SELECT count(*) FROM public.staff_content_import WHERE actor_id=actor.user_id
            AND created_at > clock_timestamp()-interval '1 hour') >= 6 THEN RETURN NULL; END IF;
    INSERT INTO public.staff_content_import(actor_id,batch,selection,tx,batch_limit)
        VALUES(actor.user_id,p_batch,p_selection,pg_current_xact_id(),p_limit) RETURNING id INTO ticket;
    RETURN ticket;
END;
$$;

CREATE FUNCTION public.editorial_submit_internal(p_session text, p_target uuid, p_base integer, p_key uuid, p_payload jsonb,
    p_revert integer, p_import uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE resource_row record;
DECLARE previous public.resource_submission%ROWTYPE;
DECLARE snapshot jsonb := p_payload;
DECLARE risky boolean := false;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF p_import IS NOT NULL THEN
        IF actor.staff_role NOT IN ('owner','admin') OR p_revert IS NOT NULL OR NOT EXISTS (
            SELECT FROM public.staff_content_import b WHERE b.id=p_import AND b.actor_id=actor.user_id
                AND b.tx=pg_current_xact_id() AND b.selection IN ('all','foundation','resources','dependencies','alternatives')
        ) THEN RETURN 'denied'; END IF;
    ELSIF p_revert IS NOT NULL THEN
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
    IF p_import IS NULL THEN
        IF NOT public.editorial_limit(actor.user_id, 'submission') THEN RETURN 'rate_limited'; END IF;
    ELSE
        IF EXISTS (SELECT FROM public.resource_submission s WHERE s.state='pending' AND
            ((p_target IS NOT NULL AND s.target_resource_id=p_target)
             OR (p_target IS NULL AND (s.payload->>'slug'=snapshot->>'slug'
                 OR s.payload->>'canonicalUrl'=snapshot->>'canonicalUrl'))))
        THEN RETURN 'duplicate'; END IF;
        UPDATE public.staff_content_import SET used=used+1 WHERE id=p_import AND used<batch_limit;
        IF NOT FOUND THEN RETURN 'batch_limit'; END IF;
    END IF;
    INSERT INTO public.resource_submission(proposer_id,target_resource_id,base_revision_no,revert_revision_no,payload,high_risk,idempotency_key,import_run_id)
        VALUES (actor.user_id,p_target,p_base,p_revert,snapshot,risky,p_key,p_import);
    RETURN 'ok';
END;
$$;

CREATE OR REPLACE FUNCTION public.editorial_submit(p_session text, p_target uuid, p_base integer, p_key uuid, p_payload jsonb,
    p_revert integer DEFAULT NULL) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT public.editorial_submit_internal(p_session,p_target,p_base,p_key,p_payload,p_revert,NULL);
$$;

CREATE FUNCTION public.staff_editorial_submit(p_session text, p_ticket uuid, p_target uuid, p_base integer, p_key uuid, p_payload jsonb)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT CASE WHEN p_ticket IS NULL THEN 'denied'
        ELSE public.editorial_submit_internal(p_session,p_target,p_base,p_key,p_payload,NULL,p_ticket) END;
$$;

REVOKE ALL ON FUNCTION public.editorial_submit_internal(text,uuid,integer,uuid,jsonb,integer,uuid) FROM PUBLIC,netlore_runtime;
REVOKE ALL ON FUNCTION public.begin_staff_content_import(text,text,text,integer),
    public.staff_editorial_submit(text,uuid,uuid,integer,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.begin_staff_content_import(text,text,text,integer),
    public.staff_editorial_submit(text,uuid,uuid,integer,uuid,jsonb) TO netlore_runtime;
