CREATE TABLE public.app_user (
    id text PRIMARY KEY REFERENCES public.auth_user (id) ON DELETE CASCADE,
    handle text NOT NULL CHECK (handle ~ '^[A-Za-z0-9_]{3,30}$'),
    display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
    bio text CHECK (char_length(bio) <= 500),
    visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX app_user_handle_key ON public.app_user (lower(handle));

ALTER TABLE public.app_user ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_user FORCE ROW LEVEL SECURITY;

CREATE POLICY app_user_read_own ON public.app_user
    FOR SELECT TO netlore_runtime
    USING (id = nullif(current_setting('app.user_id', true), ''));

CREATE POLICY app_user_provision ON public.app_user
    FOR INSERT TO netlore_migrator WITH CHECK (true);

GRANT SELECT ON public.app_user TO netlore_runtime;

CREATE FUNCTION public.provision_app_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    INSERT INTO public.app_user (id, handle, display_name)
    VALUES (NEW.id, 'user_' || substr(md5(NEW.id), 1, 24), NEW.name);
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.provision_app_user() FROM PUBLIC;

CREATE TRIGGER auth_user_provision_app_user
AFTER INSERT ON public.auth_user
FOR EACH ROW EXECUTE FUNCTION public.provision_app_user();
