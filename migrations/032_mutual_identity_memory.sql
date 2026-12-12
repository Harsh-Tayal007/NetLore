ALTER TABLE public.mutual_contact ADD COLUMN avatar_description text CHECK (char_length(avatar_description) BETWEEN 1 AND 500);
GRANT UPDATE (avatar_description) ON public.mutual_contact TO netlore_runtime;
ALTER TABLE public.mutual_account ADD UNIQUE (id,contact_id,owner_id);

CREATE TABLE public.mutual_identity_observation (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id uuid NOT NULL,
    owner_id text NOT NULL,
    account_id uuid,
    bookmark_id uuid,
    nickname text CHECK (char_length(nickname) BETWEEN 1 AND 100),
    display_name text CHECK (char_length(display_name) BETWEEN 1 AND 100),
    handle text CHECK (char_length(handle) BETWEEN 1 AND 100),
    profile_url text CHECK (octet_length(profile_url)<=2048 AND profile_url ~ '^https://[^/@?#[:space:]]+(/|$)'),
    avatar_description text CHECK (char_length(avatar_description) BETWEEN 1 AND 500),
    recognition text CHECK (char_length(recognition) BETWEEN 1 AND 500),
    reason text CHECK (char_length(reason) BETWEEN 1 AND 500),
    observed_on text CHECK (observed_on ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'
        AND pg_input_is_valid(observed_on || CASE char_length(observed_on) WHEN 4 THEN '-01-01' WHEN 7 THEN '-01' ELSE '' END,'date')),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    changed_fields text[] NOT NULL DEFAULT '{}',
    FOREIGN KEY (contact_id,owner_id) REFERENCES public.mutual_contact(id,owner_id) ON DELETE CASCADE,
    FOREIGN KEY (account_id,contact_id,owner_id) REFERENCES public.mutual_account(id,contact_id,owner_id) ON DELETE SET NULL (account_id),
    FOREIGN KEY (bookmark_id,owner_id) REFERENCES public.bookmark(id,owner_id) ON DELETE SET NULL (bookmark_id),
    CHECK (nickname IS NOT NULL OR display_name IS NOT NULL OR handle IS NOT NULL OR profile_url IS NOT NULL
        OR avatar_description IS NOT NULL OR recognition IS NOT NULL)
);
CREATE INDEX mutual_observation_contact ON public.mutual_identity_observation(owner_id,contact_id,recorded_at DESC,id DESC);
ALTER TABLE public.mutual_identity_observation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mutual_identity_observation FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_scope ON public.mutual_identity_observation FOR ALL TO netlore_runtime
    USING (owner_id=nullif(current_setting('app.user_id',true),''))
    WITH CHECK (owner_id=nullif(current_setting('app.user_id',true),''));
GRANT SELECT, INSERT, DELETE ON public.mutual_identity_observation TO netlore_runtime;
GRANT UPDATE (nickname,display_name,handle,profile_url,avatar_description,recognition,reason,observed_on,bookmark_id)
    ON public.mutual_identity_observation TO netlore_runtime;

CREATE FUNCTION public.capture_mutual_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE changed text[];
BEGIN
    IF TG_TABLE_NAME='mutual_contact' THEN
        changed := array_remove(ARRAY[
            CASE WHEN OLD.nickname IS DISTINCT FROM NEW.nickname THEN 'nickname' END,
            CASE WHEN OLD.display_name IS DISTINCT FROM NEW.display_name THEN 'display name' END,
            CASE WHEN OLD.recognition IS DISTINCT FROM NEW.recognition THEN 'recognition' END,
            CASE WHEN OLD.avatar_description IS DISTINCT FROM NEW.avatar_description THEN 'avatar' END],NULL);
        IF cardinality(changed)>0 THEN
            INSERT INTO public.mutual_identity_observation(owner_id,contact_id,nickname,display_name,recognition,avatar_description,changed_fields)
            VALUES(OLD.owner_id,OLD.id,OLD.nickname,OLD.display_name,OLD.recognition,OLD.avatar_description,changed);
        END IF;
    ELSE
        changed := array_remove(ARRAY[
            CASE WHEN OLD.handle IS DISTINCT FROM NEW.handle THEN 'handle' END,
            CASE WHEN OLD.url IS DISTINCT FROM NEW.url THEN 'profile URL' END,
            CASE WHEN OLD.platform IS DISTINCT FROM NEW.platform THEN 'platform' END],NULL);
        IF cardinality(changed)>0 THEN
            INSERT INTO public.mutual_identity_observation(owner_id,contact_id,account_id,handle,profile_url,changed_fields,reason)
            VALUES(OLD.owner_id,OLD.contact_id,OLD.id,OLD.handle,OLD.url,changed,'Previous account on ' || OLD.platform);
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER capture_mutual_contact AFTER UPDATE OF nickname,display_name,recognition,avatar_description ON public.mutual_contact
FOR EACH ROW EXECUTE FUNCTION public.capture_mutual_identity();
CREATE TRIGGER capture_mutual_account AFTER UPDATE OF handle,url,platform ON public.mutual_account
FOR EACH ROW EXECUTE FUNCTION public.capture_mutual_identity();
