CREATE TABLE public.recommendation_preference (
    owner_id text PRIMARY KEY REFERENCES public.app_user(id) ON DELETE CASCADE,
    personalized boolean NOT NULL DEFAULT false,
    dismissed text[] NOT NULL DEFAULT '{}',
    CHECK (cardinality(dismissed) <= 50 AND array_position(dismissed,NULL) IS NULL AND
      (cardinality(dismissed)=0 OR array_to_string(dismissed,',') ~ '^((resource|archive|fandom|creator|pack):[a-z0-9][a-z0-9-]{0,79})(,((resource|archive|fandom|creator|pack):[a-z0-9][a-z0-9-]{0,79}))*$'))
);
ALTER TABLE public.recommendation_preference ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_preference FORCE ROW LEVEL SECURITY;
CREATE POLICY recommendation_preference_owner ON public.recommendation_preference FOR ALL TO netlore_runtime
    USING (owner_id = nullif(current_setting('app.user_id',true),''))
    WITH CHECK (owner_id = nullif(current_setting('app.user_id',true),''));
GRANT SELECT, INSERT ON public.recommendation_preference TO netlore_runtime;
GRANT UPDATE (personalized,dismissed) ON public.recommendation_preference TO netlore_runtime;
