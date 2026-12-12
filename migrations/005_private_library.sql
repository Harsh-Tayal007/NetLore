CREATE TABLE public.private_url (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    normalized_url text NOT NULL CHECK (
        octet_length(normalized_url) <= 4096
        AND normalized_url ~ '^https?://'
        AND position(chr(92) IN normalized_url) = 0
    ),
    -- The digest keeps the unique index bounded for long URLs. The service matches the full URL too.
    normalized_hash bytea GENERATED ALWAYS AS (sha256(normalized_url::bytea)) STORED,
    host text NOT NULL CHECK (char_length(host) BETWEEN 1 AND 254),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (id, owner_id),
    UNIQUE (owner_id, normalized_hash)
);

CREATE TABLE public.bookmark (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    private_url_id uuid NOT NULL,
    original_url text NOT NULL CHECK (
        octet_length(original_url) <= 4096
        AND original_url ~* '^https?://'
        AND position(chr(92) IN original_url) = 0
    ),
    title text CHECK (char_length(title) BETWEEN 1 AND 300),
    note text CHECK (char_length(note) BETWEEN 1 AND 10000),
    -- Millisecond precision round-trips through the driver's Date and the cursor.
    saved_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (private_url_id, owner_id) REFERENCES public.private_url(id, owner_id),
    UNIQUE (owner_id, private_url_id),
    UNIQUE (id, owner_id)
);

CREATE INDEX private_url_owner_host_idx ON public.private_url(owner_id, host);
CREATE INDEX bookmark_owner_saved_idx ON public.bookmark(owner_id, saved_at DESC, id DESC);

ALTER TABLE public.private_url ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_url FORCE ROW LEVEL SECURITY;
ALTER TABLE public.bookmark ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmark FORCE ROW LEVEL SECURITY;

CREATE POLICY private_url_owner ON public.private_url FOR ALL TO netlore_runtime
    USING (owner_id = nullif(current_setting('app.user_id', true), ''))
    WITH CHECK (owner_id = nullif(current_setting('app.user_id', true), ''));

CREATE POLICY bookmark_owner ON public.bookmark FOR ALL TO netlore_runtime
    USING (owner_id = nullif(current_setting('app.user_id', true), ''))
    WITH CHECK (owner_id = nullif(current_setting('app.user_id', true), ''));

GRANT SELECT, INSERT, DELETE ON public.private_url, public.bookmark TO netlore_runtime;
GRANT UPDATE (private_url_id, original_url, title, note, updated_at) ON public.bookmark TO netlore_runtime;
