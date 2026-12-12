CREATE TABLE public.role_assignment (
    user_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('member', 'editor', 'moderator', 'admin', 'owner')),
    PRIMARY KEY (user_id, role)
);

CREATE TABLE public.owner_guard (
    singleton boolean PRIMARY KEY CHECK (singleton),
    bootstrapped boolean NOT NULL DEFAULT false,
    owner_count integer NOT NULL DEFAULT 0 CHECK (owner_count >= 0)
);
INSERT INTO public.owner_guard (singleton) VALUES (true);

CREATE TABLE public.feature_flag (
    key text PRIMARY KEY CHECK (key = 'local_registration'),
    enabled boolean NOT NULL,
    updated_by text REFERENCES public.app_user(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO public.feature_flag (key, enabled) VALUES ('local_registration', true);

CREATE TABLE public.audit_event (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id text,
    action text NOT NULL CHECK (action IN ('owner.bootstrap', 'role.grant', 'role.revoke', 'flag.set')),
    target_type text NOT NULL CHECK (target_type IN ('role', 'flag')),
    target_id text NOT NULL,
    value text NOT NULL CHECK (
       (target_type = 'role' AND value IN ('editor', 'moderator', 'admin', 'owner'))
       OR (target_type = 'flag' AND value IN ('true', 'false'))
    ),
    request_id uuid NOT NULL,
    reason_code text NOT NULL CHECK (reason_code IN ('local_operator', 'staff_request')),
    occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE public.staff_mfa_proof (
    session_id text PRIMARY KEY REFERENCES public.auth_session(id) ON DELETE CASCADE,
    factor_id text NOT NULL REFERENCES public.auth_two_factor(id) ON DELETE CASCADE,
    method text NOT NULL CHECK (method IN ('totp', 'backup')),
    verified_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE POLICY app_user_platform_read ON public.app_user
    FOR SELECT TO netlore_migrator USING (true);

CREATE FUNCTION public.reject_platform_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    RAISE EXCEPTION 'This operation is not permitted' USING ERRCODE = '42501';
END;
$$;
CREATE TRIGGER role_no_update BEFORE UPDATE OR TRUNCATE ON public.role_assignment
    FOR EACH STATEMENT EXECUTE FUNCTION public.reject_platform_mutation();
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON public.audit_event
    FOR EACH STATEMENT EXECUTE FUNCTION public.reject_platform_mutation();

CREATE FUNCTION public.track_owner_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.role = 'owner' THEN
            UPDATE public.owner_guard SET owner_count = owner_count + 1 WHERE singleton;
            IF NOT FOUND THEN RAISE EXCEPTION 'Owner guard is missing'; END IF;
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.role = 'owner' THEN
        UPDATE public.owner_guard SET owner_count = owner_count - 1 WHERE singleton AND owner_count > 1;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'The final owner cannot be removed' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN OLD;
END;
$$;
CREATE TRIGGER role_owner_count AFTER INSERT OR DELETE ON public.role_assignment
    FOR EACH ROW EXECUTE FUNCTION public.track_owner_count();

CREATE FUNCTION public.platform_context(p_session text)
RETURNS TABLE(user_id text, staff_role text, profile_handle text, mfa_method text, verified_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT s.user_id, coalesce(r.role, 'member'), u.handle, p.method, p.verified_at
    FROM public.auth_session s
    JOIN public.app_user u ON u.id = s.user_id
    JOIN public.auth_user a ON a.id = s.user_id
    LEFT JOIN public.auth_two_factor f ON f.user_id = s.user_id AND f.verified AND a.two_factor_enabled
    LEFT JOIN public.staff_mfa_proof p ON p.session_id = s.id AND p.factor_id = f.id
    LEFT JOIN LATERAL (
        SELECT role FROM public.role_assignment
        WHERE role_assignment.user_id = s.user_id
        ORDER BY array_position(ARRAY['owner','admin','moderator','editor','member'], role)
        LIMIT 1
    ) r ON true
    WHERE s.id = p_session AND s.expires_at > clock_timestamp();
$$;

CREATE FUNCTION public.platform_bootstrap_owner(p_handle text, p_request uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE target text;
BEGIN
    PERFORM 1 FROM public.owner_guard WHERE singleton FOR UPDATE;
    IF NOT FOUND OR EXISTS (SELECT 1 FROM public.owner_guard WHERE bootstrapped OR owner_count <> 0) THEN
        RETURN 'already_bootstrapped';
    END IF;
    SELECT id INTO target FROM public.app_user WHERE lower(handle) = lower(p_handle);
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    INSERT INTO public.role_assignment (user_id, role) VALUES (target, 'owner');
    UPDATE public.owner_guard SET bootstrapped = true WHERE singleton;
    INSERT INTO public.audit_event (actor_id, action, target_type, target_id, value, request_id, reason_code)
    VALUES (NULL, 'owner.bootstrap', 'role', target, 'owner', p_request, 'local_operator');
    RETURN 'ok';
END;
$$;

CREATE FUNCTION public.platform_snapshot(p_session text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role = 'member' THEN
        RETURN NULL;
    END IF;
    IF actor.staff_role NOT IN ('owner', 'admin') THEN RETURN '{}'::jsonb; END IF;
    RETURN jsonb_build_object(
        'roles', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.handle, r.role) FROM (
            SELECT u.handle, a.role FROM public.role_assignment a
            JOIN public.app_user u ON u.id = a.user_id
            ORDER BY u.handle, a.role LIMIT 100
        ) r), '[]'::jsonb),
        'audit', coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id::bigint DESC) FROM (
            SELECT a.id::text AS id, a.action, a.target_type, a.reason_code, a.occurred_at, a.value,
                CASE WHEN a.target_type = 'flag' THEN a.target_id ELSE u.handle END AS target
            FROM public.audit_event a
            LEFT JOIN public.app_user u ON a.target_type = 'role' AND a.target_id = u.id
            ORDER BY a.id DESC LIMIT 30
        ) e), '[]'::jsonb),
        'registrationEnabled', (SELECT enabled FROM public.feature_flag WHERE key = 'local_registration')
    );
END;
$$;

CREATE FUNCTION public.platform_mutate(
    p_session text, p_action text, p_target text, p_value text, p_request uuid
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
DECLARE target text;
BEGIN
    PERFORM 1 FROM public.owner_guard WHERE singleton FOR UPDATE;
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.staff_role NOT IN ('owner', 'admin') OR actor.mfa_method IS DISTINCT FROM 'totp' THEN
        RETURN 'denied';
    END IF;
    IF actor.verified_at <= clock_timestamp() - interval '5 minutes' THEN RETURN 'stale'; END IF;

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

REVOKE ALL ON FUNCTION public.reject_platform_mutation(), public.track_owner_count(),
    public.platform_context(text), public.platform_bootstrap_owner(text,uuid),
    public.platform_snapshot(text), public.platform_mutate(text,text,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.platform_context(text), public.platform_snapshot(text),
    public.platform_mutate(text,text,text,text,uuid) TO netlore_runtime;
GRANT SELECT ON public.feature_flag TO netlore_runtime;
GRANT SELECT, INSERT, UPDATE ON public.staff_mfa_proof TO netlore_runtime;
