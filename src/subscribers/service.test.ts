import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { SubscriberService } from "./service.js";
import { TokenSigner, PURPOSE_CONFIRM, PURPOSE_UNSUBSCRIBE, newConfirmToken } from "./tokens.js";
import type { Config } from "../config.js";
import type { SubscriberServiceDeps } from "./service.js";

const cfg = {
  APP_BASE_URL: "http://localhost:8080",
  CONFIRM_TOKEN_TTL_DAYS: 7,
  UNSUBSCRIBE_TOKEN_TTL_DAYS: 365,
  SUBSCRIBE_EMAIL_THROTTLE_SEC: 0,
} as Config;

function makeService(overrides: Partial<SubscriberServiceDeps> = {}): SubscriberService {
  const signer = new TokenSigner("e".repeat(32));
  const deps: SubscriberServiceDeps = {
    cfg,
    userPool: {
      withUser: vi.fn(async (_jwt, fn) => fn({} as never)),
      pool: {} as never,
      ping: async () => undefined,
    },
    servicePool: {
      withTx: vi.fn(async (fn) => fn({} as never)),
      pool: {} as never,
      ping: async () => undefined,
    },
    signer,
    queue: { enqueue: vi.fn(async () => "notification-id") },
    ...overrides,
  };
  return new SubscriberService(deps);
}

describe("SubscriberService confirm/unsubscribe GET", () => {
  const signer = new TokenSigner("e".repeat(32));
  const svc = makeService({ signer });

  it("confirmGet returns 400 without token", () => {
    const r = svc.confirmGet(undefined);
    expect(r.status).toBe(400);
    expect(r.html).toContain("Missing");
  });

  it("confirmGet returns 200 with valid token", () => {
    const { raw } = newConfirmToken();
    const tok = signer.issue(PURPOSE_CONFIRM, raw, new Date(Date.now() + 3600_000));
    const r = svc.confirmGet(tok);
    expect(r.status).toBe(200);
    expect(r.html).toContain("Confirm");
    expect(r.html).toContain('method="POST"');
  });

  it("confirmGet returns 400 for invalid token", () => {
    const r = svc.confirmGet("not-valid");
    expect(r.status).toBe(400);
  });

  it("unsubscribeGet returns 400 without token", () => {
    const r = svc.unsubscribeGet("");
    expect(r.status).toBe(400);
  });

  it("unsubscribeGet returns 200 with valid unsubscribe token", () => {
    const id = "550e8400-e29b-41d4-a716-446655440000";
    const tok = signer.issue(
      PURPOSE_UNSUBSCRIBE,
      Buffer.from(id, "utf8"),
      new Date(Date.now() + 3600_000),
    );
    const r = svc.unsubscribeGet(tok);
    expect(r.status).toBe(200);
    expect(r.html).toContain("Unsubscribe");
  });
});

describe("SubscriberService confirm/unsubscribe POST", () => {
  it("confirmPost rejects missing token", async () => {
    const svc = makeService();
    await expect(svc.confirmPost(undefined)).rejects.toMatchObject({
      status: 400,
      code: "bad_request",
    });
  });

  it("unsubscribePost rejects missing token", async () => {
    const svc = makeService();
    await expect(svc.unsubscribePost(undefined)).rejects.toMatchObject({
      status: 400,
    });
  });
});

describe("SubscriberService.subscribe", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects invalid email with 400", async () => {
    const svc = makeService();
    const promise = expect(svc.subscribe({ email: "not-an-email" })).rejects.toMatchObject({
      status: 400,
      code: "bad_request",
    });
    await vi.runAllTimersAsync();
    await promise;
  });

  it("returns 202 without calling queue when upsert returns no row", async () => {
    const queue = { enqueue: vi.fn(async () => "id") };
    const userPool = {
      withUser: vi.fn(async () => null),
      pool: {} as never,
      ping: async () => undefined,
    };
    const svc = makeService({ userPool, queue });

    const promise = svc.subscribe({ email: "user@example.com" });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.status).toBe(202);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });
});
