import type { Config } from "../config.js";
import type { ServicePool, UserPool } from "../db/pools.js";
import {
  confirmSubscriberById,
  getSubscriberByConfirmTokenHash,
  getSubscriberByEmail,
  getSubscriberById,
  hasRecentNotificationForEmail,
  unsubscribeById,
  upsertPendingSubscriber,
} from "../db/queries.js";
import { AppError } from "../httpx/errors.js";
import { NotificationQueue } from "../notifications/queue.js";
import { KIND_CONFIRM_EMAIL } from "../notifications/kinds.js";
import type { ConfirmEmailPayload } from "../notifications/kinds.js";
import {
  PURPOSE_CONFIRM,
  PURPOSE_UNSUBSCRIBE,
  TokenSigner,
  hashRawToken,
  newConfirmToken,
} from "./tokens.js";
import { renderInterstitial } from "./html.js";
import { normalizeEmail, sanitizeSource } from "./validate.js";

const UNIFORM_OK = {
  status: "accepted",
  message: "If the address is valid, a confirmation email is on its way.",
};

const MIN_HANDLER_MS = 200;

export type SubscriberServiceDeps = {
  cfg: Config;
  userPool: UserPool;
  servicePool: ServicePool;
  signer: TokenSigner;
  queue: NotificationQueue;
};

export class SubscriberService {
  constructor(private readonly deps: SubscriberServiceDeps) {}

  private now(): Date {
    return new Date();
  }

  private buildUrl(path: string, params: Record<string, string>): string {
    const u = new URL(path, this.deps.cfg.APP_BASE_URL);
    for (const [k, v] of Object.entries(params)) {
      u.searchParams.set(k, v);
    }
    return u.toString();
  }

  private async unsubscribeUrl(subscriberId: string): Promise<string> {
    const exp = new Date(
      this.now().getTime() +
        this.deps.cfg.UNSUBSCRIBE_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    const tok = this.deps.signer.issue(
      PURPOSE_UNSUBSCRIBE,
      Buffer.from(subscriberId, "utf8"),
      exp,
    );
    return this.buildUrl("/v1/subscribers/unsubscribe", { token: tok });
  }

  private async delayFloor(start: number): Promise<void> {
    const elapsed = Date.now() - start;
    if (elapsed < MIN_HANDLER_MS) {
      await new Promise((r) => setTimeout(r, MIN_HANDLER_MS - elapsed));
    }
  }

  async subscribe(body: { email?: string; source?: string }, claims?: { sub: string; email: string }): Promise<{ status: number; body: unknown }> {
    const start = Date.now();
    try {
      const norm = normalizeEmail(body.email ?? "");
      if (!norm) {
        throw AppError.badRequest("invalid email format");
      }
      const source = sanitizeSource(body.source ?? "");

      const throttleSec = this.deps.cfg.SUBSCRIBE_EMAIL_THROTTLE_SEC;
      if (throttleSec > 0) {
        const recent = await this.deps.servicePool.withTx((c) =>
          hasRecentNotificationForEmail(c, norm.email, KIND_CONFIRM_EMAIL, throttleSec),
        );
        if (recent) {
          return { status: 202, body: UNIFORM_OK };
        }
      }

      const { raw, hash } = newConfirmToken();
      const expiresAt = new Date(
        this.now().getTime() +
          this.deps.cfg.CONFIRM_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
      );
      const signedToken = this.deps.signer.issue(PURPOSE_CONFIRM, raw, expiresAt);

      const jwt = claims?.sub
        ? { sub: claims.sub, email: claims.email, role: "authenticated" as const }
        : { role: "anon" as const };

      const row = await this.deps.userPool.withUser(jwt, (c) =>
        upsertPendingSubscriber(c, {
          email: norm.email,
          confirmTokenHash: hash,
          confirmTokenExpiresAt: expiresAt,
          source: source || null,
          userId: claims?.sub ?? null,
        }),
      );

      if (!row) {
        return { status: 202, body: UNIFORM_OK };
      }

      const confirmURL = this.buildUrl("/v1/subscribers/confirm", { token: signedToken });
      const unsubURL = await this.unsubscribeUrl(row.id);
      const payload: ConfirmEmailPayload = {
        confirm_url: confirmURL,
        unsubscribe_url: unsubURL,
      };

      try {
        await this.deps.queue.enqueue(KIND_CONFIRM_EMAIL, norm.email, payload);
      } catch (err) {
        console.error("enqueue confirm failed", { err, subscriberId: row.id });
      }

      return { status: 202, body: UNIFORM_OK };
    } catch (e) {
      if (e instanceof AppError) throw e;
      console.error("subscribe failed", e);
      throw AppError.internal("subscribe failed");
    } finally {
      await this.delayFloor(start);
    }
  }

  confirmGet(token: string | undefined): { status: number; html: string } {
    const tok = (token ?? "").trim();
    if (!tok) {
      return { status: 400, html: errorHtml("Missing or invalid confirmation link.") };
    }
    try {
      this.deps.signer.verify(tok, PURPOSE_CONFIRM);
    } catch {
      return {
        status: 400,
        html: errorHtml("This confirmation link is invalid or has expired."),
      };
    }
    return {
      status: 200,
      html: renderInterstitial(
        "Confirm your subscription",
        "Click below to confirm your email address.",
        "Confirm",
        "/v1/subscribers/confirm",
        tok,
      ),
    };
  }

  async confirmPost(token: string | undefined): Promise<{ status: number; body: unknown }> {
    const tok = (token ?? "").trim();
    if (!tok) throw AppError.badRequest("missing token");
    let raw: Buffer;
    try {
      raw = this.deps.signer.verify(tok, PURPOSE_CONFIRM);
    } catch {
      throw AppError.badRequest("invalid or expired token");
    }
    const lookupHash = hashRawToken(raw);
    try {
      await this.deps.servicePool.withTx(async (c) => {
        const row = await getSubscriberByConfirmTokenHash(c, lookupHash);
        if (!row) throw new Error("not found");
        const n = await confirmSubscriberById(c, row.id);
        if (n === 0) throw new Error("not confirmed");
      });
    } catch {
      throw AppError.badRequest("invalid or expired token");
    }
    return { status: 200, body: { status: "confirmed" } };
  }

  unsubscribeGet(token: string | undefined): { status: number; html: string } {
    const tok = (token ?? "").trim();
    if (!tok) {
      return { status: 400, html: errorHtml("Missing or invalid unsubscribe link.") };
    }
    try {
      this.deps.signer.verify(tok, PURPOSE_UNSUBSCRIBE);
    } catch {
      return {
        status: 400,
        html: errorHtml("This unsubscribe link is invalid or has expired."),
      };
    }
    return {
      status: 200,
      html: renderInterstitial(
        "Unsubscribe",
        "Click below to confirm you want to stop receiving emails from us.",
        "Unsubscribe",
        "/v1/subscribers/unsubscribe",
        tok,
      ),
    };
  }

  async unsubscribePost(token: string | undefined): Promise<{ status: number; body: unknown }> {
    const tok = (token ?? "").trim();
    if (!tok) throw AppError.badRequest("missing token");
    let subjectBytes: Buffer;
    try {
      subjectBytes = this.deps.signer.verify(tok, PURPOSE_UNSUBSCRIBE);
    } catch {
      throw AppError.badRequest("invalid token");
    }
    const id = subjectBytes.toString("utf8");
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      throw AppError.badRequest("invalid token");
    }
    try {
      await this.deps.servicePool.withTx((c) => unsubscribeById(c, id));
    } catch (err) {
      console.error("unsubscribe failed", err);
      throw AppError.internal("unsubscribe failed");
    }
    return { status: 200, body: { status: "unsubscribed" } };
  }

  async mySubscription(claims: { sub: string; email: string }): Promise<{ status: string }> {
    const sub = await this.deps.userPool.withUser(
      { sub: claims.sub, email: claims.email, role: "authenticated" },
      (c) => getSubscriberByEmail(c, claims.email),
    );
    return { status: sub?.status ?? "none" };
  }

  async adminResendConfirm(id: string): Promise<void> {
    const { raw, hash } = newConfirmToken();
    const expiresAt = new Date(
      this.now().getTime() +
        this.deps.cfg.CONFIRM_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    const signed = this.deps.signer.issue(PURPOSE_CONFIRM, raw, expiresAt);

    const email = await this.deps.servicePool.withTx(async (c) => {
      const sub = await getSubscriberById(c, id);
      if (!sub) throw AppError.badRequest("subscriber not found");
      if (sub.status !== "pending") {
        throw AppError.conflict("subscriber is not pending");
      }
      const row = await upsertPendingSubscriber(c, {
        email: sub.email,
        confirmTokenHash: hash,
        confirmTokenExpiresAt: expiresAt,
        source: sub.source,
        userId: null,
      });
      if (!row) throw AppError.conflict("subscriber status changed");
      return sub.email;
    });

    const confirm = this.buildUrl("/v1/subscribers/confirm", { token: signed });
    const unsub = await this.unsubscribeUrl(id);
    await this.deps.queue.enqueue(KIND_CONFIRM_EMAIL, email, {
      confirm_url: confirm,
      unsubscribe_url: unsub,
    });
  }
}

function errorHtml(msg: string): string {
  return `<!doctype html><html><body><main><h1>Sorry</h1><p>${msg.replace(/</g, "&lt;")}</p></main></body></html>`;
}
