CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE TABLE public.resource (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (char_length(slug) <= 80 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    canonical_url text NOT NULL UNIQUE CHECK (octet_length(canonical_url) <= 2048 AND canonical_url ~ '^https?://[^/@?#[:space:]]+(/|[?#]|$)'),
    host text NOT NULL CHECK (char_length(host) BETWEEN 1 AND 253),
    state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'in_review', 'published', 'unpublished', 'redacted')),
    current_revision_no integer,
    title text CHECK (char_length(btrim(title)) BETWEEN 1 AND 140),
    description text CHECK (char_length(btrim(description)) BETWEEN 1 AND 800),
    created_by text REFERENCES public.app_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    search_text tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('pg_catalog.simple', coalesce(title, '')), 'A') ||
        setweight(to_tsvector('pg_catalog.simple', coalesce(description, '') || ' ' || host), 'B')
    ) STORED,
    CHECK (state <> 'published' OR (current_revision_no IS NOT NULL AND title IS NOT NULL AND description IS NOT NULL))
);

CREATE TABLE public.resource_revision (
    resource_id uuid NOT NULL REFERENCES public.resource(id),
    revision_no integer NOT NULL CHECK (revision_no > 0),
    author_id text REFERENCES public.app_user(id) ON DELETE SET NULL,
    editorial_snapshot jsonb,
    summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 1 AND 300),
    created_at timestamptz NOT NULL DEFAULT now(),
    redacted_at timestamptz,
    PRIMARY KEY (resource_id, revision_no),
    CHECK ((editorial_snapshot IS NULL) = (redacted_at IS NOT NULL)),
    CHECK (editorial_snapshot IS NULL OR (
        jsonb_typeof(editorial_snapshot) = 'object' AND editorial_snapshot @> '{"schemaVersion":1}'::jsonb
    ))
);

ALTER TABLE public.resource ADD CONSTRAINT resource_current_revision_fk
    FOREIGN KEY (id, current_revision_no) REFERENCES public.resource_revision(resource_id, revision_no)
    DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE public.category (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id uuid REFERENCES public.category(id) CHECK (parent_id <> id),
    slug text NOT NULL UNIQUE CHECK (char_length(slug) <= 80 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100)
);
CREATE INDEX category_parent_idx ON public.category(parent_id);

CREATE TABLE public.category_tree_guard (
    singleton boolean PRIMARY KEY CHECK (singleton),
    revision bigint NOT NULL DEFAULT 0
);
INSERT INTO public.category_tree_guard(singleton) VALUES (true);

CREATE FUNCTION public.check_category_tree() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE parent_depth integer := 0;
DECLARE subtree_height integer := 1;
DECLARE would_cycle boolean := false;
BEGIN
    UPDATE public.category_tree_guard SET revision = revision + 1 WHERE singleton;
    IF NEW.parent_id IS NULL THEN RETURN NEW; END IF;
    WITH RECURSIVE ancestors AS (
        SELECT id, parent_id, 1 AS depth FROM public.category WHERE id = NEW.parent_id
        UNION ALL
        SELECT c.id, c.parent_id, a.depth + 1 FROM public.category c JOIN ancestors a ON c.id = a.parent_id WHERE a.depth < 8
    )
    SELECT coalesce(max(depth), 0), coalesce(bool_or(id = NEW.id), false) INTO parent_depth, would_cycle FROM ancestors;
    IF NEW.id = NEW.parent_id OR would_cycle THEN
        RAISE EXCEPTION 'Invalid category parent' USING ERRCODE = '23514', CONSTRAINT = 'category_tree_cycle';
    END IF;
    IF parent_depth = 0 THEN
        RAISE EXCEPTION 'Category parent is unavailable' USING ERRCODE = '23503';
    END IF;
    IF TG_OP = 'UPDATE' THEN
        WITH RECURSIVE descendants AS (
            SELECT NEW.id AS id, 1 AS depth
            UNION ALL
            SELECT c.id, d.depth + 1 FROM public.category c JOIN descendants d ON c.parent_id = d.id WHERE d.depth < 8
        ) SELECT max(depth) INTO subtree_height FROM descendants;
    END IF;
    IF parent_depth + subtree_height > 8 THEN
        RAISE EXCEPTION 'Category nesting is too deep' USING ERRCODE = '23514', CONSTRAINT = 'category_tree_depth';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_category_tree() FROM PUBLIC;
CREATE TRIGGER category_tree_validation BEFORE INSERT OR UPDATE OF parent_id ON public.category
    FOR EACH ROW EXECUTE FUNCTION public.check_category_tree();

CREATE TABLE public.resource_category (
    resource_id uuid NOT NULL REFERENCES public.resource(id),
    category_id uuid NOT NULL REFERENCES public.category(id),
    PRIMARY KEY (resource_id, category_id)
);
CREATE INDEX resource_category_category_idx ON public.resource_category(category_id, resource_id);

CREATE TABLE public.resource_claim (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    resource_id uuid NOT NULL,
    revision_no integer NOT NULL,
    claim_type text NOT NULL CHECK (char_length(btrim(claim_type)) BETWEEN 1 AND 60),
    value text NOT NULL CHECK (char_length(btrim(value)) BETWEEN 1 AND 500),
    evidence_url text NOT NULL CHECK (octet_length(evidence_url) <= 2048 AND evidence_url ~ '^https?://[^/@?#[:space:]]+(/|[?#]|$)'),
    observed_at date NOT NULL,
    verification_state text NOT NULL CHECK (verification_state IN ('documented', 'uncertain', 'disputed')),
    search_text tsvector GENERATED ALWAYS AS (to_tsvector('pg_catalog.simple', claim_type || ' ' || value)) STORED,
    FOREIGN KEY (resource_id, revision_no) REFERENCES public.resource_revision(resource_id, revision_no)
);
CREATE INDEX resource_claim_revision_idx ON public.resource_claim(resource_id, revision_no);
CREATE INDEX resource_claim_search_idx ON public.resource_claim USING gin(search_text) WHERE verification_state = 'documented';

CREATE TABLE public.resource_alternative (
    resource_id uuid NOT NULL,
    revision_no integer NOT NULL,
    alternative_id uuid NOT NULL REFERENCES public.resource(id),
    reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 300),
    PRIMARY KEY (resource_id, revision_no, alternative_id),
    FOREIGN KEY (resource_id, revision_no) REFERENCES public.resource_revision(resource_id, revision_no),
    CHECK (resource_id <> alternative_id)
);
CREATE INDEX resource_alternative_target_idx ON public.resource_alternative(alternative_id);
CREATE INDEX resource_published_updated_idx ON public.resource(updated_at DESC, id) WHERE state = 'published';
CREATE INDEX resource_published_slug_idx ON public.resource(slug) WHERE state = 'published';
CREATE INDEX resource_published_search_idx ON public.resource USING gin(search_text) WHERE state = 'published';
CREATE INDEX resource_published_title_idx ON public.resource USING gin(lower(title) public.gin_trgm_ops) WHERE state = 'published';

CREATE VIEW public.directory_resource WITH (security_barrier = true) AS
    SELECT r.id, r.slug, r.canonical_url, r.host, r.title, r.description, r.search_text
    FROM public.resource r JOIN public.resource_revision v ON v.resource_id = r.id AND v.revision_no = r.current_revision_no
    WHERE r.state = 'published' AND v.redacted_at IS NULL;

CREATE VIEW public.directory_resource_category WITH (security_barrier = true) AS
    SELECT link.resource_id, link.category_id FROM public.resource_category link
    JOIN public.directory_resource r ON r.id = link.resource_id;

CREATE VIEW public.directory_category WITH (security_barrier = true) AS
    WITH RECURSIVE visible(id) AS (
        SELECT category_id FROM public.directory_resource_category
        UNION
        SELECT c.parent_id FROM public.category c JOIN visible v ON c.id = v.id WHERE c.parent_id IS NOT NULL
    ) SELECT c.id, c.slug, c.name, c.parent_id FROM public.category c JOIN visible v ON c.id = v.id;

CREATE VIEW public.directory_claim WITH (security_barrier = true) AS
    SELECT c.resource_id, c.claim_type, c.value, c.evidence_url, c.observed_at, c.verification_state, c.search_text
    FROM public.resource_claim c JOIN public.directory_resource visible ON visible.id = c.resource_id
    JOIN public.resource r ON r.id = c.resource_id AND r.current_revision_no = c.revision_no;

CREATE VIEW public.directory_alternative WITH (security_barrier = true) AS
    SELECT a.resource_id, target.slug, target.title, target.host, a.reason
    FROM public.resource_alternative a JOIN public.directory_resource source ON source.id = a.resource_id
    JOIN public.resource r ON r.id = a.resource_id AND r.current_revision_no = a.revision_no
    JOIN public.directory_resource target ON target.id = a.alternative_id;

REVOKE ALL ON public.resource, public.resource_revision, public.category, public.category_tree_guard,
    public.resource_category, public.resource_claim, public.resource_alternative FROM PUBLIC, netlore_runtime;
GRANT SELECT ON public.directory_resource, public.directory_category, public.directory_resource_category,
    public.directory_claim, public.directory_alternative TO netlore_runtime;

ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_action_check, DROP CONSTRAINT audit_event_target_type_check,
    DROP CONSTRAINT audit_event_check;
ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_target_action_check CHECK (
    (target_type = 'role' AND action IN ('owner.bootstrap', 'role.grant', 'role.revoke') AND value IN ('editor', 'moderator', 'admin', 'owner'))
    OR (target_type = 'flag' AND action = 'flag.set' AND value IN ('true', 'false'))
    OR (target_type = 'resource' AND action = 'resource.seed' AND value = 'local_seed' AND reason_code = 'local_operator')
);

CREATE OR REPLACE FUNCTION public.platform_snapshot(p_session text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor record;
BEGIN
    SELECT * INTO actor FROM public.platform_context(p_session);
    IF NOT FOUND OR actor.mfa_method IS DISTINCT FROM 'totp' OR actor.staff_role = 'member' THEN RETURN NULL; END IF;
    IF actor.staff_role NOT IN ('owner', 'admin') THEN RETURN '{}'::jsonb; END IF;
    RETURN jsonb_build_object(
        'roles', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.handle, r.role) FROM (
            SELECT u.handle, a.role FROM public.role_assignment a JOIN public.app_user u ON u.id = a.user_id
            ORDER BY u.handle, a.role LIMIT 100
        ) r), '[]'::jsonb),
        'audit', coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id::bigint DESC) FROM (
            SELECT a.id::text AS id, a.action, a.target_type, a.reason_code, a.occurred_at, a.value,
                CASE WHEN a.target_type = 'role' THEN u.handle ELSE a.target_id END AS target
            FROM public.audit_event a LEFT JOIN public.app_user u ON a.target_type = 'role' AND a.target_id = u.id
            ORDER BY a.id DESC LIMIT 30
        ) e), '[]'::jsonb),
        'registrationEnabled', (SELECT enabled FROM public.feature_flag WHERE key = 'local_registration')
    );
END;
$$;
