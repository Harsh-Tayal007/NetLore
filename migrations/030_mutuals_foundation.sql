CREATE TABLE public.mutual_contact (
    id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    owner_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    nickname text CHECK (char_length(nickname) BETWEEN 1 AND 100),
    display_name text CHECK (char_length(display_name) BETWEEN 1 AND 100),
    recognition text CHECK (char_length(recognition) BETWEEN 1 AND 500),
    notes text CHECK (char_length(notes) BETWEEN 1 AND 4000),
    relationship text NOT NULL DEFAULT 'unknown' CHECK (relationship IN ('unknown','following','mutual','former')),
    favorite boolean NOT NULL DEFAULT false,
    follow_reason text CHECK (char_length(follow_reason) BETWEEN 1 AND 500),
    discovery text CHECK (char_length(discovery) BETWEEN 1 AND 500),
    followed_on text,
    mutual_since text,
    creator_slug text REFERENCES netlore_creator.creator(slug) ON DELETE SET NULL,
    version integer NOT NULL DEFAULT 1 CHECK (version>0),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (id,owner_id),
    CHECK (nickname IS NOT NULL OR display_name IS NOT NULL),
    CHECK (followed_on IS NULL OR (followed_on ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$' AND
        pg_input_is_valid(followed_on || CASE char_length(followed_on) WHEN 4 THEN '-01-01' WHEN 7 THEN '-01' ELSE '' END,'date'))),
    CHECK (mutual_since IS NULL OR (mutual_since ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$' AND
        pg_input_is_valid(mutual_since || CASE char_length(mutual_since) WHEN 4 THEN '-01-01' WHEN 7 THEN '-01' ELSE '' END,'date')))
);
CREATE INDEX mutual_contact_owner ON public.mutual_contact (owner_id,id);

CREATE TABLE public.mutual_account (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL,
    contact_id uuid NOT NULL,
    platform text NOT NULL CHECK (platform IN ('x','instagram','reddit','discord','tumblr','youtube','bluesky','twitch','github','website')),
    handle text CHECK (char_length(handle) BETWEEN 1 AND 100),
    url text CHECK (octet_length(url)<=2048 AND url ~ '^https://[^/@?#[:space:]]+(/|$)'),
    label text CHECK (char_length(label) BETWEEN 1 AND 100),
    is_primary boolean NOT NULL DEFAULT false,
    FOREIGN KEY (contact_id,owner_id) REFERENCES public.mutual_contact(id,owner_id) ON DELETE CASCADE,
    CHECK (handle IS NOT NULL OR url IS NOT NULL)
);
CREATE INDEX mutual_account_owner_contact ON public.mutual_account (owner_id,contact_id);
CREATE UNIQUE INDEX mutual_account_primary ON public.mutual_account (contact_id) WHERE is_primary;
CREATE UNIQUE INDEX mutual_account_unique_url ON public.mutual_account (contact_id,platform,url) WHERE url IS NOT NULL;
CREATE UNIQUE INDEX mutual_account_unique_handle ON public.mutual_account (contact_id,platform,lower(handle)) WHERE handle IS NOT NULL;

CREATE TABLE public.mutual_circle (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60 AND name=normalize(btrim(name),NFC)),
    UNIQUE (id,owner_id)
);
CREATE UNIQUE INDEX mutual_circle_name ON public.mutual_circle (owner_id,lower(regexp_replace(name,' +',' ','g')));

CREATE TABLE public.mutual_circle_member (
    owner_id text NOT NULL,
    contact_id uuid NOT NULL,
    circle_id uuid NOT NULL,
    PRIMARY KEY (contact_id,circle_id),
    FOREIGN KEY (contact_id,owner_id) REFERENCES public.mutual_contact(id,owner_id) ON DELETE CASCADE,
    FOREIGN KEY (circle_id,owner_id) REFERENCES public.mutual_circle(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX mutual_circle_membership ON public.mutual_circle_member (owner_id,circle_id,contact_id);

CREATE TABLE public.mutual_tag (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60 AND name=normalize(btrim(name),NFC)),
    lookup text NOT NULL CHECK (char_length(lookup) BETWEEN 1 AND 120),
    UNIQUE (id,owner_id),
    UNIQUE (owner_id,lookup)
);
CREATE TABLE public.mutual_tag_assignment (
    owner_id text NOT NULL,
    contact_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    PRIMARY KEY (contact_id,tag_id),
    FOREIGN KEY (contact_id,owner_id) REFERENCES public.mutual_contact(id,owner_id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id,owner_id) REFERENCES public.mutual_tag(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX mutual_tag_assignment_owner ON public.mutual_tag_assignment (owner_id,tag_id);

CREATE TABLE public.mutual_fandom (
    owner_id text NOT NULL,
    contact_id uuid NOT NULL,
    fandom_id uuid NOT NULL REFERENCES netlore_fandom.community(id) ON DELETE CASCADE,
    PRIMARY KEY (contact_id,fandom_id),
    FOREIGN KEY (contact_id,owner_id) REFERENCES public.mutual_contact(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX mutual_fandom_owner ON public.mutual_fandom (owner_id,fandom_id);

CREATE TABLE public.mutual_bookmark (
    owner_id text NOT NULL,
    contact_id uuid NOT NULL,
    bookmark_id uuid NOT NULL,
    PRIMARY KEY (contact_id,bookmark_id),
    FOREIGN KEY (contact_id,owner_id) REFERENCES public.mutual_contact(id,owner_id) ON DELETE CASCADE,
    FOREIGN KEY (bookmark_id,owner_id) REFERENCES public.bookmark(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX mutual_bookmark_owner ON public.mutual_bookmark (owner_id,bookmark_id);

CREATE FUNCTION public.mutual_require_public_reference() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
    IF TG_TABLE_NAME='mutual_fandom' THEN
        IF NOT EXISTS (SELECT FROM public.fandom_catalog WHERE id=NEW.fandom_id) THEN RAISE check_violation; END IF;
    ELSIF NEW.creator_slug IS NOT NULL AND (TG_OP='INSERT' OR NEW.creator_slug IS DISTINCT FROM OLD.creator_slug) THEN
        IF NOT EXISTS (SELECT FROM public.creator_catalog WHERE slug=NEW.creator_slug) THEN RAISE check_violation; END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER mutual_fandom_must_be_public BEFORE INSERT OR UPDATE OF fandom_id ON public.mutual_fandom
FOR EACH ROW EXECUTE FUNCTION public.mutual_require_public_reference();
CREATE TRIGGER mutual_creator_must_be_public BEFORE INSERT OR UPDATE OF creator_slug ON public.mutual_contact
FOR EACH ROW EXECUTE FUNCTION public.mutual_require_public_reference();

DO $$
DECLARE private_table text;
BEGIN
    FOREACH private_table IN ARRAY ARRAY['mutual_contact','mutual_account','mutual_circle','mutual_circle_member','mutual_tag',
        'mutual_tag_assignment','mutual_fandom','mutual_bookmark']
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',private_table);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',private_table);
        EXECUTE format('CREATE POLICY owner_scope ON public.%I FOR ALL TO netlore_runtime
            USING (owner_id=nullif(current_setting(''app.user_id'',true),''''))
            WITH CHECK (owner_id=nullif(current_setting(''app.user_id'',true),''''))',private_table);
        EXECUTE format('GRANT SELECT, INSERT, DELETE ON public.%I TO netlore_runtime',private_table);
    END LOOP;
END;
$$;
GRANT UPDATE (nickname,display_name,recognition,notes,relationship,favorite,follow_reason,discovery,followed_on,
    mutual_since,creator_slug,version,updated_at) ON public.mutual_contact TO netlore_runtime;
GRANT UPDATE (platform,handle,url,label,is_primary) ON public.mutual_account TO netlore_runtime;

