CREATE SCHEMA netlore_extension;
REVOKE ALL ON SCHEMA netlore_extension FROM PUBLIC, netlore_runtime;

CREATE TABLE netlore_extension.grant (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    challenge text NOT NULL UNIQUE CHECK (challenge ~ '^[a-f0-9]{64}$'),
    token_hash text UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
    approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    activated_at timestamptz,
    expires_at timestamptz,
    revoked_at timestamptz,
    CHECK ((token_hash IS NULL)=(activated_at IS NULL) AND (activated_at IS NULL)=(expires_at IS NULL))
);
CREATE INDEX extension_owner_grants ON netlore_extension.grant(owner_id,approved_at DESC);

CREATE FUNCTION public.extension_approve(p_session text,p_challenge text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    IF p_challenge IS NULL OR p_challenge !~ '^[a-f0-9]{64}$' THEN RETURN 'invalid'; END IF;
    PERFORM 1 FROM public.app_user WHERE id=actor.user_id FOR UPDATE;
    IF (SELECT count(*) FROM netlore_extension.grant WHERE owner_id=actor.user_id AND
        (approved_at>clock_timestamp()-interval '1 hour' OR (expires_at>clock_timestamp() AND revoked_at IS NULL))) >= 10
        THEN RETURN 'limit'; END IF;
    INSERT INTO netlore_extension.grant(owner_id,challenge) VALUES(actor.user_id,p_challenge) ON CONFLICT DO NOTHING;
    RETURN CASE WHEN FOUND THEN 'ok' ELSE 'conflict' END;
END $$;

CREATE FUNCTION public.extension_redeem(p_challenge text,p_token_hash text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    WITH claimed AS (
      UPDATE netlore_extension.grant SET token_hash=p_token_hash,activated_at=clock_timestamp(),
          expires_at=clock_timestamp()+interval '30 days'
      WHERE challenge=p_challenge AND p_token_hash ~ '^[a-f0-9]{64}$' AND token_hash IS NULL AND revoked_at IS NULL
          AND approved_at>clock_timestamp()-interval '5 minutes' RETURNING id
    ) SELECT EXISTS(SELECT FROM claimed);
$$;

CREATE FUNCTION public.extension_owner(p_token_hash text) RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT owner_id FROM netlore_extension.grant WHERE token_hash=p_token_hash AND revoked_at IS NULL AND expires_at>clock_timestamp();
$$;

CREATE FUNCTION public.extension_grants(p_session text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    SELECT coalesce(jsonb_agg(to_jsonb(g) ORDER BY g."approvedAt" DESC),'[]'::jsonb)
    FROM (SELECT e.id,e.approved_at AS "approvedAt",e.activated_at AS "activatedAt",e.expires_at AS "expiresAt"
        FROM netlore_extension.grant e JOIN public.platform_context(p_session) a ON e.owner_id=a.user_id
        WHERE e.revoked_at IS NULL AND (e.expires_at>statement_timestamp()
           OR (e.activated_at IS NULL AND e.approved_at>statement_timestamp()-interval '5 minutes'))
        ORDER BY e.approved_at DESC LIMIT 10) g;
$$;

CREATE FUNCTION public.extension_revoke(p_session text,p_id uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
    WITH removed AS (
      UPDATE netlore_extension.grant g SET revoked_at=clock_timestamp()
      FROM public.platform_context(p_session) a WHERE g.id=p_id AND g.owner_id=a.user_id AND g.revoked_at IS NULL
      RETURNING g.id
    ) SELECT EXISTS(SELECT FROM removed);
$$;

REVOKE ALL ON FUNCTION public.extension_approve(text,text),public.extension_redeem(text,text),
    public.extension_owner(text),public.extension_grants(text),public.extension_revoke(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.extension_approve(text,text),public.extension_redeem(text,text),
    public.extension_owner(text),public.extension_grants(text),public.extension_revoke(text,uuid) TO netlore_runtime;
