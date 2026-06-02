import type pg from "pg";

export type UpsertPendingRow = {
  id: string;
  email: string;
  status: string;
};

export async function upsertPendingSubscriber(
  client: pg.PoolClient,
  params: {
    email: string;
    confirmTokenHash: Buffer;
    confirmTokenExpiresAt: Date;
    source: string | null;
    userId: string | null;
  },
): Promise<UpsertPendingRow | null> {
  const res = await client.query<UpsertPendingRow>(
    `INSERT INTO public.subscribers (email, status, confirm_token_hash, confirm_token_expires_at, source, user_id)
     VALUES ($1, 'pending', $2, $3, $4, $5)
     ON CONFLICT (email) DO UPDATE
        SET confirm_token_hash = EXCLUDED.confirm_token_hash,
            confirm_token_expires_at = EXCLUDED.confirm_token_expires_at,
            source = COALESCE(public.subscribers.source, EXCLUDED.source),
            user_id = COALESCE(public.subscribers.user_id, EXCLUDED.user_id),
            updated_at = now()
        WHERE public.subscribers.status = 'pending'
     RETURNING id, email, status`,
    [
      params.email,
      params.confirmTokenHash,
      params.confirmTokenExpiresAt,
      params.source,
      params.userId,
    ],
  );
  return res.rows[0] ?? null;
}

export async function getSubscriberByEmail(
  client: pg.PoolClient,
  email: string,
): Promise<{ id: string; status: string } | null> {
  const res = await client.query<{ id: string; status: string }>(
    `SELECT id, status FROM public.subscribers WHERE email = $1`,
    [email],
  );
  return res.rows[0] ?? null;
}

export async function getSubscriberByConfirmTokenHash(
  client: pg.PoolClient,
  hash: Buffer,
): Promise<{ id: string } | null> {
  const res = await client.query<{ id: string }>(
    `SELECT id FROM public.subscribers
     WHERE confirm_token_hash = $1 AND status = 'pending'
     LIMIT 1`,
    [hash],
  );
  return res.rows[0] ?? null;
}

export async function confirmSubscriberById(
  client: pg.PoolClient,
  id: string,
): Promise<number> {
  const res = await client.query(
    `UPDATE public.subscribers
        SET status = 'confirmed',
            confirmed_at = COALESCE(confirmed_at, now()),
            confirm_token_hash = NULL,
            confirm_token_expires_at = NULL,
            updated_at = now()
      WHERE id = $1
        AND status IN ('pending','confirmed')
        AND unsubscribed_at IS NULL`,
    [id],
  );
  return res.rowCount ?? 0;
}

export async function unsubscribeById(
  client: pg.PoolClient,
  id: string,
): Promise<number> {
  const res = await client.query(
    `UPDATE public.subscribers
        SET status = 'unsubscribed',
            unsubscribed_at = now(),
            confirm_token_hash = NULL,
            confirm_token_expires_at = NULL,
            updated_at = now()
      WHERE id = $1 AND status <> 'unsubscribed'`,
    [id],
  );
  return res.rowCount ?? 0;
}

export async function getSubscriberById(
  client: pg.PoolClient,
  id: string,
): Promise<{ id: string; email: string; status: string; source: string | null } | null> {
  const res = await client.query<{
    id: string;
    email: string;
    status: string;
    source: string | null;
  }>(
    `SELECT id, email, status, source FROM public.subscribers WHERE id = $1`,
    [id],
  );
  return res.rows[0] ?? null;
}

export async function enqueueNotification(
  client: pg.PoolClient,
  kind: string,
  toEmail: string,
  payload: object,
): Promise<string> {
  const res = await client.query<{ id: string }>(
    `INSERT INTO public.notifications (kind, to_email, payload)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [kind, toEmail, JSON.stringify(payload)],
  );
  return res.rows[0]!.id;
}

export async function hasRecentNotificationForEmail(
  client: pg.PoolClient,
  toEmail: string,
  kind: string,
  windowSeconds: number,
): Promise<boolean> {
  const res = await client.query<{ recent: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM public.notifications
        WHERE to_email = $1
          AND kind = $2
          AND created_at > now() - ($3::int * interval '1 second')
          AND status IN ('pending','sending','sent')
     ) AS recent`,
    [toEmail, kind, windowSeconds],
  );
  return res.rows[0]?.recent ?? false;
}

export type ClaimedNotification = {
  id: string;
  kind: string;
  to_email: string;
  payload: object;
  attempts: number;
};

export async function claimDueNotifications(
  client: pg.PoolClient,
  limit: number,
  leaseSeconds: number,
): Promise<ClaimedNotification[]> {
  const res = await client.query<{
    id: string;
    kind: string;
    to_email: string;
    payload: object;
    attempts: number;
  }>(
    `WITH due AS (
       SELECT id FROM public.notifications
        WHERE status = 'pending'
          AND next_attempt_at <= now()
          AND (locked_until IS NULL OR locked_until <= now())
        ORDER BY next_attempt_at
        LIMIT $1
        FOR UPDATE SKIP LOCKED
     )
     UPDATE public.notifications n
        SET status = 'sending',
            attempts = n.attempts + 1,
            locked_until = now() + ($2::int * interval '1 second'),
            updated_at = now()
       FROM due
      WHERE n.id = due.id
      RETURNING n.id, n.kind, n.to_email, n.payload, n.attempts`,
    [limit, leaseSeconds],
  );
  return res.rows;
}

export async function markNotificationSent(
  client: pg.PoolClient,
  id: string,
): Promise<void> {
  await client.query(
    `UPDATE public.notifications
        SET status = 'sent', locked_until = NULL, last_error = NULL, updated_at = now()
      WHERE id = $1`,
    [id],
  );
}

export async function scheduleNotificationRetry(
  client: pg.PoolClient,
  id: string,
  nextAttemptAt: Date,
  lastError: string,
): Promise<void> {
  await client.query(
    `UPDATE public.notifications
        SET status = 'pending', next_attempt_at = $2, last_error = $3,
            locked_until = NULL, updated_at = now()
      WHERE id = $1`,
    [id, nextAttemptAt, lastError],
  );
}

export async function markNotificationFailed(
  client: pg.PoolClient,
  id: string,
  lastError: string,
): Promise<void> {
  await client.query(
    `UPDATE public.notifications
        SET status = 'failed', locked_until = NULL, last_error = $2, updated_at = now()
      WHERE id = $1`,
    [id, lastError],
  );
}

export async function markNotificationDead(
  client: pg.PoolClient,
  id: string,
  lastError: string,
): Promise<void> {
  await client.query(
    `UPDATE public.notifications
        SET status = 'dead', locked_until = NULL, last_error = $2, updated_at = now()
      WHERE id = $1`,
    [id, lastError],
  );
}

export async function insertEmailLog(
  client: pg.PoolClient,
  params: {
    notificationId: string;
    toEmailHash: Buffer;
    provider: string;
    providerMessageId: string | null;
    status: string;
    error: string | null;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO public.email_log (notification_id, to_email_hash, provider, provider_message_id, status, error)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      params.notificationId,
      params.toEmailHash,
      params.provider,
      params.providerMessageId,
      params.status,
      params.error,
    ],
  );
}

export async function countSendsLastDay(client: pg.PoolClient): Promise<number> {
  const res = await client.query<{ total: string }>(
    `SELECT count(*)::bigint AS total FROM public.notifications
      WHERE status = 'sent' AND updated_at > now() - interval '1 day'`,
  );
  return Number(res.rows[0]?.total ?? 0);
}

export async function isAdmin(client: pg.PoolClient, userId: string): Promise<boolean> {
  const res = await client.query<{ is_admin: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM public.admins WHERE user_id = $1) AS is_admin`,
    [userId],
  );
  return res.rows[0]?.is_admin ?? false;
}

export async function listSubscribers(
  client: pg.PoolClient,
  limit: number,
  offset: number,
  statusFilter: string | null,
): Promise<unknown[]> {
  const res = await client.query(
    `SELECT id, email, status, confirmed_at, unsubscribed_at, source, created_at
     FROM public.subscribers
     WHERE ($3::text IS NULL OR status = $3::text)
     ORDER BY created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset, statusFilter],
  );
  return res.rows;
}

export async function countSubscribers(
  client: pg.PoolClient,
  statusFilter: string | null,
): Promise<number> {
  const res = await client.query<{ total: string }>(
    `SELECT count(*)::bigint AS total FROM public.subscribers
     WHERE ($1::text IS NULL OR status = $1::text)`,
    [statusFilter],
  );
  return Number(res.rows[0]?.total ?? 0);
}

export async function listNotifications(
  client: pg.PoolClient,
  limit: number,
  offset: number,
  statusFilter: string | null,
): Promise<unknown[]> {
  const res = await client.query(
    `SELECT id, kind, to_email, status, attempts, last_error, next_attempt_at, created_at
     FROM public.notifications
     WHERE ($3::text IS NULL OR status = $3::text)
     ORDER BY created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset, statusFilter],
  );
  return res.rows;
}

export async function countNotifications(
  client: pg.PoolClient,
  statusFilter: string | null,
): Promise<number> {
  const res = await client.query<{ total: string }>(
    `SELECT count(*)::bigint AS total FROM public.notifications
     WHERE ($1::text IS NULL OR status = $1::text)`,
    [statusFilter],
  );
  return Number(res.rows[0]?.total ?? 0);
}
