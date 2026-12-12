CREATE TABLE public.resource_watch (
    user_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    resource_id uuid NOT NULL REFERENCES public.resource(id) ON DELETE CASCADE,
    notify_on_change boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (user_id, resource_id)
);
CREATE INDEX resource_watch_subscribers ON public.resource_watch(resource_id, user_id) WHERE notify_on_change;

CREATE TABLE public.notification (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind = 'availability_changed'),
    resource_id uuid NOT NULL,
    resource_revision integer NOT NULL,
    state text NOT NULL CHECK (state IN ('up','degraded','blocked','redirected','gone','unknown')),
    created_at timestamptz NOT NULL,
    read_at timestamptz CHECK (read_at >= created_at),
    dedupe_key text NOT NULL CHECK (dedupe_key ~ '^health:[1-9][0-9]{0,18}$'),
    UNIQUE (user_id, dedupe_key),
    FOREIGN KEY (resource_id, resource_revision)
        REFERENCES public.resource_revision(resource_id, revision_no) ON DELETE CASCADE
);
CREATE INDEX notification_inbox ON public.notification(user_id, id DESC);
CREATE INDEX notification_revision ON public.notification(resource_id, resource_revision);

ALTER TABLE public.resource_watch ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resource_watch FORCE ROW LEVEL SECURITY;
ALTER TABLE public.notification ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification FORCE ROW LEVEL SECURITY;

CREATE POLICY resource_watch_owner ON public.resource_watch FOR ALL TO netlore_runtime
    USING (user_id = nullif(current_setting('app.user_id', true), ''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')
        AND EXISTS (SELECT FROM public.directory_resource r WHERE r.id = resource_id));
CREATE POLICY notification_owner ON public.notification FOR ALL TO netlore_runtime
    USING (user_id = nullif(current_setting('app.user_id', true), ''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true), ''));

-- The migration-owned transition trigger is the only notification producer.
CREATE POLICY resource_watch_delivery ON public.resource_watch FOR SELECT TO netlore_migrator USING (true);
CREATE POLICY notification_delivery ON public.notification FOR INSERT TO netlore_migrator WITH CHECK (true);
REVOKE ALL ON public.resource_watch, public.notification FROM PUBLIC;
GRANT SELECT, DELETE, INSERT (user_id, resource_id), UPDATE (notify_on_change) ON public.resource_watch TO netlore_runtime;
GRANT SELECT, UPDATE (read_at) ON public.notification TO netlore_runtime;

CREATE FUNCTION netlore_jobs.notify_availability_transition() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE observation bigint;
BEGIN
    SELECT c.id INTO observation FROM netlore_jobs.health_check c
    JOIN public.directory_resource r ON r.id = c.resource_id AND r.revision = c.revision
    WHERE c.resource_id = NEW.resource_id AND c.revision = NEW.revision
        AND c.checked_at = NEW.last_changed_at AND c.outcome = NEW.state
    ORDER BY c.id DESC LIMIT 1;
    IF NOT FOUND THEN RETURN NEW; END IF;

    INSERT INTO public.notification(user_id, kind, resource_id, resource_revision, state, created_at, dedupe_key)
    SELECT w.user_id, 'availability_changed', NEW.resource_id, NEW.revision, NEW.state, NEW.last_changed_at,
        'health:' || observation::text
    FROM public.resource_watch w
    WHERE w.resource_id = NEW.resource_id AND w.notify_on_change AND w.created_at <= NEW.last_changed_at
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION netlore_jobs.notify_availability_transition() FROM PUBLIC;
CREATE TRIGGER notify_availability_transition AFTER UPDATE OF state ON netlore_jobs.resource_health
    FOR EACH ROW WHEN (OLD.state IS DISTINCT FROM NEW.state)
    EXECUTE FUNCTION netlore_jobs.notify_availability_transition();
