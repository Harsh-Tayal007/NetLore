CREATE TABLE public.import_batch (
  owner_id text NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  file_hash bytea NOT NULL CHECK (octet_length(file_hash) = 32),
  format text NOT NULL CHECK (format IN ('json', 'csv', 'html')),
  duplicate_policy text NOT NULL CHECK (duplicate_policy IN ('skip', 'merge')),
  state text NOT NULL DEFAULT 'previewed' CHECK (state IN ('previewed', 'committed')),
  row_count integer NOT NULL CHECK (row_count BETWEEN 0 AND 5000),
  duplicate_count integer NOT NULL CHECK (duplicate_count BETWEEN 0 AND row_count),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '1 day'),
  CHECK (expires_at > created_at),
  PRIMARY KEY (owner_id, id)
);

ALTER TABLE public.import_batch ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_batch FORCE ROW LEVEL SECURITY;
CREATE POLICY import_batch_owner ON public.import_batch
  USING (owner_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (owner_id = nullif(current_setting('app.user_id', true), ''));
GRANT SELECT, INSERT, DELETE ON public.import_batch TO netlore_runtime;
GRANT UPDATE (state, duplicate_count) ON public.import_batch TO netlore_runtime;
