CREATE FUNCTION netlore_archive.validate_ratio_observation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF split_part(NEW.original_source_url, '#', 1) = split_part(NEW.response_source_url, '#', 1)
        OR NEW.observed_at > (statement_timestamp() AT TIME ZONE 'UTC')::date THEN
        RAISE check_violation USING CONSTRAINT = 'ratio_observation_valid';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER validate_ratio_observation
BEFORE INSERT OR UPDATE OF original_source_url, response_source_url, observed_at ON netlore_archive.ratio_detail
FOR EACH ROW EXECUTE FUNCTION netlore_archive.validate_ratio_observation();

-- Recheck legacy drafts at publication. Counts can always be withdrawn.
CREATE TRIGGER validate_public_ratio_observation
BEFORE UPDATE OF counts_public ON netlore_archive.ratio_detail
FOR EACH ROW WHEN (NEW.counts_public) EXECUTE FUNCTION netlore_archive.validate_ratio_observation();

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
    OR (target_type = 'rights' AND action = 'rights.review' AND value IN ('hidden','restored','declined') AND reason_code = 'staff_request')
    OR (target_type = 'account' AND action = 'account.delete' AND value = 'deleted' AND reason_code = 'account_request')
    OR (target_type = 'resource' AND action = 'resource.recheck' AND value = 'queued' AND reason_code = 'staff_request')
    OR (target_type = 'job' AND action = 'job.retry' AND value = 'queued' AND reason_code = 'staff_request')
    OR (target_type = 'archive' AND action IN ('archive.publish','archive.reject','archive.hide','archive.hide_counts')
        AND value ~ '^[1-9][0-9]{0,9}$' AND reason_code = 'staff_request')
);

CREATE FUNCTION public.withdraw_archive_counts(p_session text, p_slug text, p_revision integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target netlore_archive.archive_entry%ROWTYPE;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    IF actor.verified_at IS NULL OR actor.verified_at <= clock_timestamp() - interval '5 minutes' THEN RETURN 'stale'; END IF;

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

REVOKE ALL ON FUNCTION netlore_archive.validate_ratio_observation(), public.withdraw_archive_counts(text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.withdraw_archive_counts(text,text,integer) TO netlore_runtime;
