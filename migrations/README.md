# Database migrations

These SQL files are copied from the original Go backend and applied with [goose](https://github.com/pressly/goose) or manually in the Supabase SQL editor.

## Apply on Supabase

1. Install the Supabase CLI and link your project, **or** open **SQL Editor** in the dashboard.
2. Run each file in order: `0001` through `0006` (use only the `-- +goose Up` section; stop before `-- +goose Down`).
3. Ensure the `auth` schema exists (Supabase provides `auth.users`, `auth.uid()`, `auth.jwt()`).

## Local development

```bash
export DATABASE_URL="postgresql://..."
goose -dir migrations postgres "$DATABASE_URL" up
```

## Roles

Production Supabase ships `anon`, `authenticated`, and `service_role`. Migration `0006_audit_fixes.sql` revokes broad grants and re-grants only what RLS expects.
