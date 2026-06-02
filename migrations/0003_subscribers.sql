-- +goose Up
CREATE TABLE IF NOT EXISTS public.subscribers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email citext UNIQUE NOT NULL,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
    confirm_token_hash bytea,
    confirm_token_expires_at timestamptz,
    confirmed_at timestamptz,
    unsubscribed_at timestamptz,
    source text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.subscribers
    ADD CONSTRAINT subscribers_pending_clean
    CHECK (
        (status = 'pending' AND confirmed_at IS NULL AND unsubscribed_at IS NULL)
        OR (status = 'confirmed' AND confirmed_at IS NOT NULL AND unsubscribed_at IS NULL)
        OR (status = 'unsubscribed' AND unsubscribed_at IS NOT NULL)
    );

CREATE INDEX IF NOT EXISTS subscribers_status_idx ON public.subscribers(status);

ALTER TABLE public.subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscribers FORCE ROW LEVEL SECURITY;

CREATE POLICY subscribers_insert_pending ON public.subscribers
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (
        status = 'pending'
        AND confirmed_at IS NULL
        AND unsubscribed_at IS NULL
    );

CREATE POLICY subscribers_select_owner ON public.subscribers
    FOR SELECT
    TO authenticated
    USING (lower(email::text) = lower(coalesce(auth.jwt() ->> 'email', '')));

CREATE POLICY subscribers_select_admin ON public.subscribers
    FOR SELECT
    TO authenticated
    USING (EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = auth.uid()));

-- +goose Down
DROP POLICY IF EXISTS subscribers_select_admin ON public.subscribers;
DROP POLICY IF EXISTS subscribers_select_owner ON public.subscribers;
DROP POLICY IF EXISTS subscribers_insert_pending ON public.subscribers;
DROP TABLE IF EXISTS public.subscribers;
