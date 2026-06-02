# ftf-backend (Node)

Newsletter API with double opt-in, Supabase Postgres (RLS), and Resend.

## Stack

- **Express** + TypeScript
- **pg** (user pool with JWT claims + service role pool)
- **Resend** for outbound mail
- Separate **worker** process for the `notifications` queue

## Setup

1. Copy `.env.example` to `.env` and fill values (mirror the Go service env).
2. Apply SQL migrations in `migrations/` to your Supabase project (see `migrations/README.md`).
3. Install and run:

```bash
npm install
npm run dev          # API on :8080
npm run dev:worker   # notification worker
```

## API

| Method | Path | Auth |
|--------|------|------|
| POST | `/v1/subscribers` | optional JWT |
| GET/POST | `/v1/subscribers/confirm` | HMAC token |
| GET/POST | `/v1/subscribers/unsubscribe` | HMAC token |
| GET | `/v1/me/subscription` | JWT |
| GET | `/v1/admin/subscribers` | admin JWT |
| GET | `/v1/admin/notifications` | admin JWT |
| POST | `/v1/admin/subscribers/:id/resend-confirm` | admin JWT |
| GET | `/healthz`, `/readyz` | none |

## Scripts

- `npm run build` — compile to `dist/`
- `npm start` / `npm run worker` — production binaries
- `npm test` — unit tests (vitest): config, tokens, HTML, templates, email hash, subscriber service

## Deploy

Run two processes: web (`npm start`) and worker (`npm run worker`). Point `APP_BASE_URL` at the public API URL.
