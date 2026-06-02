import { Router } from "express";
import type { SubscriberService } from "./service.js";
import { writeHtml, writeJson } from "../httpx/middleware.js";
import { AppError } from "../httpx/errors.js";

export function createSubscriberRoutes(svc: SubscriberService): Router {
  const r = Router();

  r.post("/", async (req, res, next) => {
    try {
      const result = await svc.subscribe(req.body, req.claims);
      writeJson(res, result.status, result.body);
    } catch (e) {
      next(e);
    }
  });

  r.get("/confirm", (req, res) => {
    const { status, html } = svc.confirmGet(
      typeof req.query.token === "string" ? req.query.token : undefined,
    );
    writeHtml(res, status, html);
  });

  r.post("/confirm", async (req, res, next) => {
    try {
      const token =
        (typeof req.body?.token === "string" ? req.body.token : undefined) ??
        (typeof req.query.token === "string" ? req.query.token : undefined);
      const result = await svc.confirmPost(token);
      writeJson(res, result.status, result.body);
    } catch (e) {
      next(e);
    }
  });

  r.get("/unsubscribe", (req, res) => {
    const { status, html } = svc.unsubscribeGet(
      typeof req.query.token === "string" ? req.query.token : undefined,
    );
    writeHtml(res, status, html);
  });

  r.post("/unsubscribe", async (req, res, next) => {
    try {
      const token =
        (typeof req.body?.token === "string" ? req.body.token : undefined) ??
        (typeof req.query.token === "string" ? req.query.token : undefined);
      const result = await svc.unsubscribePost(token);
      writeJson(res, result.status, result.body);
    } catch (e) {
      next(e);
    }
  });

  return r;
}

export function createMeRoutes(svc: SubscriberService): Router {
  const r = Router();
  r.get("/subscription", async (req, res, next) => {
    try {
      if (!req.claims?.email) {
        throw AppError.unauthorized("login required");
      }
      const body = await svc.mySubscription(req.claims);
      writeJson(res, 200, body);
    } catch (e) {
      next(e);
    }
  });
  return r;
}
