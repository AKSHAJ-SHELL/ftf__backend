import { Router } from "express";
import type { UserPool } from "../db/pools.js";
import {
  countNotifications,
  countSubscribers,
  listNotifications,
  listSubscribers,
} from "../db/queries.js";
import type { SubscriberService } from "../subscribers/service.js";
import { writeJson } from "../httpx/middleware.js";
import { AppError } from "../httpx/errors.js";

function parseLimit(raw: unknown, def = 50, max = 200): number {
  const n = typeof raw === "string" ? parseInt(raw, 10) : def;
  if (!Number.isFinite(n) || n < 1) return def;
  return Math.min(n, max);
}

function parseOffset(raw: unknown): number {
  const n = typeof raw === "string" ? parseInt(raw, 10) : 0;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function createAdminRoutes(
  userPool: UserPool,
  subscribers: SubscriberService,
): Router {
  const r = Router();

  r.get("/subscribers", async (req, res, next) => {
    try {
      const claims = req.claims!;
      const limit = parseLimit(req.query.limit);
      const offset = parseOffset(req.query.offset);
      const status =
        typeof req.query.status === "string" ? req.query.status : null;
      const [rows, total] = await userPool.withUser(
        { sub: claims.sub, email: claims.email, role: "authenticated" },
        async (c) => {
          const items = await listSubscribers(c, limit, offset, status);
          const count = await countSubscribers(c, status);
          return [items, count] as const;
        },
      );
      writeJson(res, 200, { items: rows, total, limit, offset });
    } catch (e) {
      next(e);
    }
  });

  r.get("/notifications", async (req, res, next) => {
    try {
      const claims = req.claims!;
      const limit = parseLimit(req.query.limit);
      const offset = parseOffset(req.query.offset);
      const status =
        typeof req.query.status === "string" ? req.query.status : null;
      const [rows, total] = await userPool.withUser(
        { sub: claims.sub, email: claims.email, role: "authenticated" },
        async (c) => {
          const items = await listNotifications(c, limit, offset, status);
          const count = await countNotifications(c, status);
          return [items, count] as const;
        },
      );
      writeJson(res, 200, { items: rows, total, limit, offset });
    } catch (e) {
      next(e);
    }
  });

  r.post("/subscribers/:id/resend-confirm", async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
        throw AppError.badRequest("invalid subscriber id");
      }
      await subscribers.adminResendConfirm(id);
      writeJson(res, 202, { status: "queued" });
    } catch (e) {
      next(e);
    }
  });

  return r;
}
