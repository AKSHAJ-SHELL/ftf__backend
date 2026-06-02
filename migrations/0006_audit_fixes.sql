-- +goose Up
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

GRANT INSERT, UPDATE, SELECT ON public.subscribers TO anon, authenticated;
GRANT SELECT ON public.admins TO authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT SELECT ON public.email_log TO authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

CREATE INDEX IF NOT EXISTS subscribers_confirm_token_hash_idx
    ON public.subscribers(confirm_token_hash)
    WHERE confirm_token_hash IS NOT NULL;

CREATE POLICY subscribers_update_pending ON public.subscribers
    FOR UPDATE
    TO anon, authenticated
    USING (
        status = 'pending'
        AND confirmed_at IS NULL
        AND unsubscribed_at IS NULL
    )
    WITH CHECK (
        status = 'pending'
        AND confirmed_at IS NULL
        AND unsubscribed_at IS NULL
    );

ALTER TABLE public.subscribers
    ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS subscribers_user_id_idx
    ON public.subscribers(user_id)
    WHERE user_id IS NOT NULL;

DROP POLICY IF EXISTS subscribers_select_owner ON public.subscribers;
CREATE POLICY subscribers_select_owner ON public.subscribers
    FOR SELECT
    TO authenticated
    USING (
        (user_id IS NOT NULL AND user_id = auth.uid())
        OR lower(email::text) = lower(coalesce(auth.jwt() ->> 'email', ''))
    );

CREATE POLICY email_log_delete_admin ON public.email_log
    FOR DELETE
    TO authenticated
    USING (EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = auth.uid()));

-- +goose Down
DROP POLICY IF EXISTS email_log_delete_admin ON public.email_log;
DROP POLICY IF EXISTS subscribers_select_owner ON public.subscribers;
CREATE POLICY subscribers_select_owner ON public.subscribers
    FOR SELECT
    TO authenticated
    USING (lower(email::text) = lower(coalesce(auth.jwt() ->> 'email', '')));
DROP INDEX IF EXISTS public.subscribers_user_id_idx;
ALTER TABLE public.subscribers DROP COLUMN IF EXISTS user_id;
DROP POLICY IF EXISTS subscribers_update_pending ON public.subscribers;
DROP INDEX IF EXISTS public.subscribers_confirm_token_hash_idx;
