import type { Config } from "../config.js";
import type { ServicePool } from "../db/pools.js";
import {
  claimDueNotifications,
  countSendsLastDay,
  insertEmailLog,
  markNotificationDead,
  markNotificationSent,
  scheduleNotificationRetry,
} from "../db/queries.js";
import { hashEmailBytes } from "../httpx/emailHash.js";
import type { EmailSender } from "./resend.js";
import { KIND_CONFIRM_EMAIL, type ConfirmEmailPayload } from "./kinds.js";
import {
  confirmEmailHtml,
  confirmEmailSubject,
  confirmEmailText,
} from "./templates.js";

const LEASE_SECONDS = 60;
const MAX_ATTEMPTS = 6;
const POLL_MS = 1000;

function backoffSeconds(attempts: number): number {
  const base = Math.min(3600, 30 * 2 ** Math.max(0, attempts - 1));
  return base;
}

export type WorkerDeps = {
  cfg: Config;
  pool: ServicePool;
  sender: EmailSender;
};

export async function runWorker(deps: WorkerDeps, signal: AbortSignal): Promise<void> {
  const { cfg, pool, sender } = deps;
  const intervalMs = Math.max(100, Math.floor(1000 / cfg.OUTBOUND_EMAIL_RPS));
  let lastSend = 0;

  while (!signal.aborted) {
    try {
      const daily = await pool.withTx((c) => countSendsLastDay(c));
      if (daily >= cfg.MAX_DAILY_EMAILS) {
        await sleep(5000, signal);
        continue;
      }

      const batch = await pool.withTx((c) =>
        claimDueNotifications(c, cfg.WORKER_CONCURRENCY, LEASE_SECONDS),
      );
      if (batch.length === 0) {
        await sleep(POLL_MS, signal);
        continue;
      }

      for (const n of batch) {
        if (signal.aborted) break;
        const now = Date.now();
        const wait = intervalMs - (now - lastSend);
        if (wait > 0) await sleep(wait, signal);

        try {
          const { messageId } = await sendOne(sender, n);
          await pool.withTx((c) => markNotificationSent(c, n.id));
          await pool.withTx((c) =>
            insertEmailLog(c, {
              notificationId: n.id,
              toEmailHash: hashEmailBytes(n.to_email),
              provider: "resend",
              providerMessageId: messageId,
              status: "sent",
              error: null,
            }),
          );
          lastSend = Date.now();
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (n.attempts >= MAX_ATTEMPTS) {
            await pool.withTx((c) => markNotificationDead(c, n.id, msg));
            await pool.withTx((c) =>
              insertEmailLog(c, {
                notificationId: n.id,
                toEmailHash: hashEmailBytes(n.to_email),
                provider: "resend",
                providerMessageId: null,
                status: "dead",
                error: msg,
              }),
            );
          } else {
            const next = new Date(Date.now() + backoffSeconds(n.attempts) * 1000);
            await pool.withTx((c) => scheduleNotificationRetry(c, n.id, next, msg));
            await pool.withTx((c) =>
              insertEmailLog(c, {
                notificationId: n.id,
                toEmailHash: hashEmailBytes(n.to_email),
                provider: "resend",
                providerMessageId: null,
                status: "failed",
                error: msg,
              }),
            );
          }
        }
      }
    } catch (err) {
      console.error("worker loop error", err);
      await sleep(POLL_MS, signal);
    }
  }
}

async function sendOne(
  sender: EmailSender,
  n: { id: string; kind: string; to_email: string; payload: object },
): Promise<{ messageId: string | null }> {
  if (n.kind === KIND_CONFIRM_EMAIL) {
    const p = n.payload as ConfirmEmailPayload;
    const confirm_url = p.confirm_url ?? (p as { ConfirmURL?: string }).ConfirmURL;
    const unsubscribe_url =
      p.unsubscribe_url ?? (p as { UnsubscribeURL?: string }).UnsubscribeURL;
    if (!confirm_url || !unsubscribe_url) {
      throw new Error("invalid confirm_email payload");
    }
    const payload: ConfirmEmailPayload = { confirm_url, unsubscribe_url };
    return sender.send({
      to: n.to_email,
      subject: confirmEmailSubject(),
      html: confirmEmailHtml(payload),
      text: confirmEmailText(payload),
      idempotencyKey: n.id,
    });
  }
  throw new Error(`unknown notification kind: ${n.kind}`);
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const t = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
