CREATE TABLE public.collection_tree_guard (
    owner_id text PRIMARY KEY REFERENCES public.app_user(id) ON DELETE CASCADE,
    revision bigint NOT NULL DEFAULT 0
);

CREATE TABLE public.collection (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    parent_id uuid CHECK (parent_id <> id),
    title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
    position integer NOT NULL CHECK (position >= 0),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (id, owner_id),
    FOREIGN KEY (parent_id, owner_id) REFERENCES public.collection(id, owner_id)
);
CREATE INDEX collection_owner_parent_position_idx ON public.collection(owner_id, parent_id, position, id);

CREATE TABLE public.collection_item (
    collection_id uuid NOT NULL,
    bookmark_id uuid NOT NULL,
    owner_id text NOT NULL,
    position integer NOT NULL CHECK (position >= 0),
    PRIMARY KEY (collection_id, bookmark_id),
    FOREIGN KEY (collection_id, owner_id) REFERENCES public.collection(id, owner_id) ON DELETE CASCADE,
    FOREIGN KEY (bookmark_id, owner_id) REFERENCES public.bookmark(id, owner_id) ON DELETE CASCADE
);
CREATE INDEX collection_item_bookmark_owner_idx ON public.collection_item(bookmark_id, owner_id);

CREATE TABLE public.personal_tag (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
    normalized_name text NOT NULL CHECK (char_length(normalized_name) BETWEEN 1 AND 80),
    UNIQUE (id, owner_id),
    UNIQUE (owner_id, normalized_name)
);

CREATE TABLE public.bookmark_tag (
    bookmark_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    owner_id text NOT NULL,
    PRIMARY KEY (bookmark_id, tag_id),
    FOREIGN KEY (bookmark_id, owner_id) REFERENCES public.bookmark(id, owner_id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id, owner_id) REFERENCES public.personal_tag(id, owner_id) ON DELETE CASCADE
);
CREATE INDEX bookmark_tag_tag_owner_idx ON public.bookmark_tag(tag_id, owner_id);
CREATE INDEX bookmark_title_note_search_idx ON public.bookmark USING gin (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(note, ''))
);

DO $$
DECLARE private_table text;
BEGIN
    FOREACH private_table IN ARRAY ARRAY['collection_tree_guard','collection','collection_item','personal_tag','bookmark_tag']
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', private_table);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', private_table);
        EXECUTE format(
            'CREATE POLICY owner_scope ON public.%I FOR ALL TO netlore_runtime
             USING (owner_id = nullif(current_setting(''app.user_id'', true), ''''))
             WITH CHECK (owner_id = nullif(current_setting(''app.user_id'', true), ''''))',
            private_table
        );
    END LOOP;
END;
$$;

GRANT SELECT, INSERT ON public.collection_tree_guard TO netlore_runtime;
GRANT UPDATE (revision) ON public.collection_tree_guard TO netlore_runtime;
GRANT SELECT, INSERT, DELETE ON public.collection, public.collection_item, public.personal_tag, public.bookmark_tag TO netlore_runtime;
GRANT UPDATE (parent_id, title, position) ON public.collection TO netlore_runtime;

CREATE FUNCTION public.check_collection_tree() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE parent_depth integer := 0;
DECLARE subtree_height integer := 1;
DECLARE would_cycle boolean := false;
BEGIN
    -- A real row write prevents stale snapshots from accepting concurrent moves.
    INSERT INTO public.collection_tree_guard(owner_id) VALUES (NEW.owner_id)
    ON CONFLICT (owner_id) DO UPDATE SET revision = public.collection_tree_guard.revision + 1;

    IF NEW.parent_id = NEW.id THEN
        RAISE EXCEPTION 'Invalid collection parent' USING ERRCODE = '23514', CONSTRAINT = 'collection_tree_cycle';
    END IF;
    IF NEW.parent_id IS NOT NULL THEN
        WITH RECURSIVE ancestors AS (
            SELECT id, parent_id, 1 AS depth FROM public.collection
            WHERE id = NEW.parent_id AND owner_id = NEW.owner_id
            UNION ALL
            SELECT c.id, c.parent_id, a.depth + 1 FROM public.collection c
            JOIN ancestors a ON c.id = a.parent_id WHERE c.owner_id = NEW.owner_id AND a.depth <= 8
        )
        SELECT coalesce(max(depth), 0), coalesce(bool_or(id = NEW.id), false)
        INTO parent_depth, would_cycle FROM ancestors;
        IF parent_depth = 0 THEN
            RAISE EXCEPTION 'Collection parent is unavailable' USING ERRCODE = '23503';
        END IF;
        IF would_cycle THEN
            RAISE EXCEPTION 'Invalid collection parent' USING ERRCODE = '23514', CONSTRAINT = 'collection_tree_cycle';
        END IF;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        WITH RECURSIVE descendants AS (
            SELECT NEW.id AS id, 1 AS depth
            UNION ALL
            SELECT c.id, d.depth + 1 FROM public.collection c
            JOIN descendants d ON c.parent_id = d.id WHERE c.owner_id = NEW.owner_id AND d.depth <= 8
        )
        SELECT max(depth) INTO subtree_height FROM descendants;
    END IF;
    IF parent_depth + subtree_height > 8 THEN
        RAISE EXCEPTION 'Collection nesting is too deep' USING ERRCODE = '23514', CONSTRAINT = 'collection_tree_depth';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_collection_tree() FROM PUBLIC;
CREATE TRIGGER collection_tree_validation BEFORE INSERT OR UPDATE OF parent_id ON public.collection
    FOR EACH ROW EXECUTE FUNCTION public.check_collection_tree();
