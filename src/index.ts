import express from "express";
import { loadConfig } from "./config.js";
import { createUserPool, createServicePool } from "./db/pools.js";
import { initEmailHashKey } from "./httpx/emailHash.js";
import { initTrustedProxies } from "./httpx/clientIp.js";
import {
  corsMiddleware,
  errorHandler,
  rateLimitPerMinute,
  requestId,
  securityHeaders,
  writeHtml,
  writeJson,
} from "./httpx/middleware.js";
import { initJwt } from "./auth/jwt.js";
import { createAuthMiddleware } from "./auth/middleware.js";
import { TokenSigner } from "./subscribers/tokens.js";
import { NotificationQueue } from "./notifications/queue.js";
import { SubscriberService } from "./subscribers/service.js";
import { createMeRoutes } from "./subscribers/routes.js";
import { createAdminRoutes } from "./admins/routes.js";
import { logFatal } from "./logFatal.js";

async function main(): Promise<void> {
  const cfg = loadConfig();
  initEmailHashKey(cfg.EMAIL_HASH_KEY);
  initTrustedProxies(cfg.trustedProxyCidrs);
  initJwt(cfg);

  const userPool = createUserPool(cfg.DATABASE_URL, cfg.POOL_MAX_CONNS);
  const servicePool = createServicePool(
    cfg.DATABASE_URL_SERVICE_ROLE,
    cfg.POOL_MAX_CONNS,
  );

  const signer = new TokenSigner(cfg.TOKEN_SIGNING_KEY);
  const queue = new NotificationQueue(servicePool);
  const subSvc = new SubscriberService({
    cfg,
    userPool,
    servicePool,
    signer,
    queue,
  });
  const auth = createAuthMiddleware(cfg, userPool);

  const app = express();
  app.set("trust proxy", cfg.trustedProxyCidrs.length > 0);
  app.use(requestId);
  app.use(securityHeaders);
  app.use(corsMiddleware(cfg.allowedOrigins));
  app.use(express.json({ limit: "4kb" }));

  app.get("/healthz", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.get("/readyz", async (_req, res) => {
    try {
      await Promise.all([userPool.ping(), servicePool.ping()]);
      res.status(200).json({ status: "ready" });
    } catch {
      res.status(503).json({ status: "not_ready" });
    }
  });

  const v1 = express.Router();
  const form = express.urlencoded({ extended: false });

  v1.post(
    "/subscribers",
    rateLimitPerMinute(cfg.RATE_LIMIT_SUBSCRIBERS_PER_MIN),
    auth.optionalUser,
    async (req, res, next) => {
      try {
        const result = await subSvc.subscribe(req.body, req.claims);
        writeJson(res, result.status, result.body);
      } catch (e) {
        next(e);
      }
    },
  );

  v1.get(
    "/subscribers/confirm",
    rateLimitPerMinute(cfg.RATE_LIMIT_CONFIRM_PER_MIN),
    (req, res) => {
      const out = subSvc.confirmGet(
        typeof req.query.token === "string" ? req.query.token : undefined,
      );
      writeHtml(res, out.status, out.html);
    },
  );

  v1.post(
    "/subscribers/confirm",
    rateLimitPerMinute(cfg.RATE_LIMIT_CONFIRM_PER_MIN),
    form,
    async (req, res, next) => {
      try {
        const token =
          (typeof req.body?.token === "string" ? req.body.token : undefined) ??
          (typeof req.query.token === "string" ? req.query.token : undefined);
        const result = await subSvc.confirmPost(token);
        writeJson(res, result.status, result.body);
      } catch (e) {
        next(e);
      }
    },
  );

  v1.get(
    "/subscribers/unsubscribe",
    rateLimitPerMinute(cfg.RATE_LIMIT_DEFAULT_PER_MIN),
    (req, res) => {
      const out = subSvc.unsubscribeGet(
        typeof req.query.token === "string" ? req.query.token : undefined,
      );
      writeHtml(res, out.status, out.html);
    },
  );

  v1.post(
    "/subscribers/unsubscribe",
    rateLimitPerMinute(cfg.RATE_LIMIT_DEFAULT_PER_MIN),
    form,
    async (req, res, next) => {
      try {
        const token =
          (typeof req.body?.token === "string" ? req.body.token : undefined) ??
          (typeof req.query.token === "string" ? req.query.token : undefined);
        const result = await subSvc.unsubscribePost(token);
        writeJson(res, result.status, result.body);
      } catch (e) {
        next(e);
      }
    },
  );

  v1.use(
    "/me",
    rateLimitPerMinute(cfg.RATE_LIMIT_DEFAULT_PER_MIN),
    auth.requireUser,
    createMeRoutes(subSvc),
  );

  v1.use(
    "/admin",
    rateLimitPerMinute(cfg.RATE_LIMIT_DEFAULT_PER_MIN),
    auth.requireAdmin,
    createAdminRoutes(userPool, subSvc),
  );

  app.use("/v1", v1);
  app.use(errorHandler);

  const server = app.listen(cfg.PORT, () => {
    console.log(`listening on :${cfg.PORT}`);
  });

  const shutdown = () => {
    server.close(() => {
      void userPool.pool.end();
      void servicePool.pool.end();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  logFatal(err);
  process.exit(1);
});
