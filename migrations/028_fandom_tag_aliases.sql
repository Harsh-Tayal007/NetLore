CREATE TABLE netlore_fandom.tag_alias (
    name text PRIMARY KEY CHECK (
        char_length(name) BETWEEN 1 AND 60 AND name = normalize(btrim(name), NFC)
        AND name !~ '[[:cntrl:]<>/\\]' AND name !~ U&'[\200B-\200F\202A-\202E\2060-\206F\FEFF]'
    ),
    tag netlore_fandom.slug NOT NULL REFERENCES netlore_fandom.tag(slug)
);
CREATE UNIQUE INDEX tag_alias_normalized ON netlore_fandom.tag_alias (lower(regexp_replace(name, ' +', ' ', 'g')));
CREATE INDEX tag_alias_tag ON netlore_fandom.tag_alias (tag);

DO $$
DECLARE prior text;
BEGIN
    SELECT pg_get_expr(conbin, conrelid) INTO STRICT prior
    FROM pg_constraint WHERE conrelid='public.audit_event'::regclass AND conname='audit_event_target_action_check';
    ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_target_action_check;
    EXECUTE 'ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK ((' || prior ||
        ') OR (target_type=''fandom'' AND action=''fandom.change'' AND reason_code=''staff_request'' AND value=''tag_alias''))';
END;
$$;

CREATE FUNCTION netlore_fandom.check_tag_alias_collision() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
    IF EXISTS (SELECT FROM netlore_fandom.tag_alias WHERE lower(regexp_replace(name, ' +', ' ', 'g')) =
        lower(normalize(regexp_replace(NEW.name, ' +', ' ', 'g'), NFC))) THEN
        RAISE unique_violation;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER fandom_tag_name_reserved BEFORE INSERT OR UPDATE OF name ON netlore_fandom.tag
FOR EACH ROW EXECUTE FUNCTION netlore_fandom.check_tag_alias_collision();

CREATE FUNCTION public.add_fandom_tag_alias(p_session text, p_tag text, p_name text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
DECLARE lookup text := lower(normalize(regexp_replace(p_name, ' +', ' ', 'g'), NFC));
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR coalesce(actor.staff_role,'') NOT IN ('owner','admin') THEN RETURN 'denied'; END IF;
    IF actor.verified_at IS NULL OR actor.verified_at <= clock_timestamp() - interval '5 minutes' THEN RETURN 'stale'; END IF;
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

CREATE VIEW public.fandom_public_tag_alias WITH (security_barrier=true) AS
    SELECT DISTINCT tag.slug::text AS tag, alias.name
    FROM public.fandom_catalog f
    JOIN netlore_fandom.tag tag ON tag.slug::text=ANY(f.tag_slugs)
    JOIN netlore_fandom.tag_alias alias ON alias.tag=tag.slug;

REVOKE ALL ON FUNCTION public.add_fandom_tag_alias(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_fandom_tag_alias(text,text,text) TO netlore_runtime;
GRANT SELECT ON public.fandom_public_tag_alias TO netlore_runtime;

