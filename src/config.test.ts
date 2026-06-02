import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const base: NodeJS.ProcessEnv = {
  DATABASE_URL: "postgresql://localhost:5432/postgres",
  DATABASE_URL_SERVICE_ROLE: "postgresql://localhost:5432/postgres",
  SUPABASE_PROJECT_REF: "testref",
  SUPABASE_JWT_SECRET: "jwt-secret-at-least-32-characters-long",
  RESEND_FROM_ADDRESS: "Test <test@example.com>",
  APP_BASE_URL: "http://localhost:8080",
  TOKEN_SIGNING_KEY: "a".repeat(32),
  EMAIL_HASH_KEY: "b".repeat(32),
  ALLOWED_ORIGINS: "http://localhost:3000",
};

describe("loadConfig", () => {
  it("loads valid env", () => {
    const cfg = loadConfig({ ...base });
    expect(cfg.PORT).toBe(8080);
    expect(cfg.allowedOrigins).toEqual(["http://localhost:3000"]);
    expect(cfg.trustedProxyCidrs).toEqual([]);
  });

  it("parses comma-separated origins and proxy CIDRs", () => {
    const cfg = loadConfig({
      ...base,
      ALLOWED_ORIGINS: "https://a.com, https://b.com",
      TRUSTED_PROXY_CIDRS: "10.0.0.0/8",
    });
    expect(cfg.allowedOrigins).toEqual(["https://a.com", "https://b.com"]);
    expect(cfg.trustedProxyCidrs).toEqual(["10.0.0.0/8"]);
  });

  it("rejects both JWT secret and JWKS", () => {
    expect(() =>
      loadConfig({
        ...base,
        SUPABASE_JWKS_URL: "https://testref.supabase.co/auth/v1/.well-known/jwks.json",
      }),
    ).toThrow(/only one of/i);
  });

  it("requires one of JWT secret or JWKS", () => {
    const { SUPABASE_JWT_SECRET: _, ...rest } = base;
    expect(() => loadConfig(rest)).toThrow();
  });

  it("rejects wildcard origins", () => {
    expect(() => loadConfig({ ...base, ALLOWED_ORIGINS: "*" })).toThrow(/ALLOWED_ORIGINS/);
  });

  it("rejects empty origins list", () => {
    expect(() => loadConfig({ ...base, ALLOWED_ORIGINS: "  ,  " })).toThrow(/ALLOWED_ORIGINS/);
  });
});
