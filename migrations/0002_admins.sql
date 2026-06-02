-- +goose Up
CREATE TABLE IF NOT EXISTS public.admins (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admins FORCE ROW LEVEL SECURITY;

CREATE POLICY admins_select_self ON public.admins
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- +goose Down
DROP POLICY IF EXISTS admins_select_self ON public.admins;
DROP TABLE IF EXISTS public.admins;
