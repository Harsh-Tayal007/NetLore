ALTER TABLE public.mutual_contact ADD COLUMN archived_at timestamptz;
ALTER TABLE public.mutual_contact ADD COLUMN import_origin uuid;
CREATE UNIQUE INDEX mutual_contact_import_origin ON public.mutual_contact(owner_id,import_origin) WHERE import_origin IS NOT NULL;
GRANT UPDATE (archived_at) ON public.mutual_contact TO netlore_runtime;
CREATE INDEX mutual_contact_active ON public.mutual_contact(owner_id,updated_at DESC,id DESC) WHERE archived_at IS NULL;

CREATE TABLE public.mutual_reminder (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL,
    contact_id uuid NOT NULL,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
    due_at timestamptz NOT NULL,
    state text NOT NULL DEFAULT 'scheduled' CHECK (state IN ('scheduled','completed','dismissed','cancelled')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (contact_id,owner_id) REFERENCES public.mutual_contact(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX mutual_reminder_due ON public.mutual_reminder(owner_id,due_at,id) WHERE state='scheduled';
ALTER TABLE public.mutual_reminder ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mutual_reminder FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_scope ON public.mutual_reminder FOR ALL TO netlore_runtime
    USING (owner_id=nullif(current_setting('app.user_id',true),''))
    WITH CHECK (owner_id=nullif(current_setting('app.user_id',true),''));
GRANT SELECT, INSERT, DELETE ON public.mutual_reminder TO netlore_runtime;
GRANT UPDATE (title,due_at,state) ON public.mutual_reminder TO netlore_runtime;
