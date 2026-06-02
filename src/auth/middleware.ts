import type { NextFunction, Request, Response } from "express";
import type { Config } from "../config.js";
import type { UserPool } from "../db/pools.js";
import { isAdmin } from "../db/queries.js";
import { AppError } from "../httpx/errors.js";
import { bearerFromHeader, verifyJwt, type Claims } from "./jwt.js";

declare global {
  namespace Express {
    interface Request {
      claims?: Claims;
    }
  }
}

const adminCache = new Map<string, { ok: boolean; exp: number }>();
const ADMIN_TTL_MS = 60_000;

async function checkAdmin(
  userPool: UserPool,
  claims: Claims,
): Promise<boolean> {
  const hit = adminCache.get(claims.sub);
  if (hit && hit.exp > Date.now()) return hit.ok;
  const ok = await userPool.withUser(
    { sub: claims.sub, email: claims.email, role: "authenticated" },
    (client) => isAdmin(client, claims.sub),
  );
  adminCache.set(claims.sub, { ok, exp: Date.now() + ADMIN_TTL_MS });
  return ok;
}

export function createAuthMiddleware(cfg: Config, userPool: UserPool) {
  async function extract(req: Request): Promise<Claims | null> {
    const raw = bearerFromHeader(req.headers.authorization);
    if (!raw) return null;
    return verifyJwt(cfg, raw);
  }

  return {
    optionalUser(req: Request, _res: Response, next: NextFunction): void {
      extract(req)
        .then((c) => {
          if (c) req.claims = c;
          next();
        })
        .catch(next);
    },

    requireUser(req: Request, _res: Response, next: NextFunction): void {
      extract(req)
        .then((c) => {
          if (!c) return next(AppError.unauthorized("authentication required"));
          req.claims = c;
          next();
        })
        .catch(next);
    },

    requireAdmin(req: Request, _res: Response, next: NextFunction): void {
      extract(req)
        .then(async (c) => {
          if (!c) return next(AppError.unauthorized("authentication required"));
          const ok = await checkAdmin(userPool, c);
          if (!ok) return next(AppError.forbidden("admin required"));
          req.claims = c;
          next();
        })
        .catch(next);
    },
  };
}
