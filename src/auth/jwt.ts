import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTPayload,
} from "jose";
import type { Config } from "../config.js";

export type Claims = {
  sub: string;
  email: string;
  role: string;
};

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export function initJwt(cfg: Config): void {
  if (cfg.SUPABASE_JWKS_URL) {
    jwks = createRemoteJWKSet(new URL(cfg.SUPABASE_JWKS_URL));
  }
}

export async function verifyJwt(
  cfg: Config,
  token: string,
): Promise<Claims | null> {
  const issuer = `https://${cfg.SUPABASE_PROJECT_REF}.supabase.co/auth/v1`;
  let payload: JWTPayload;
  try {
    if (cfg.SUPABASE_JWT_SECRET) {
      const secret = new TextEncoder().encode(cfg.SUPABASE_JWT_SECRET);
      const result = await jwtVerify(token, secret, {
        issuer,
        audience: "authenticated",
        clockTolerance: 30,
        requiredClaims: ["exp", "sub"],
      });
      payload = result.payload;
    } else if (jwks) {
      const result = await jwtVerify(token, jwks, {
        issuer,
        audience: "authenticated",
        clockTolerance: 30,
        requiredClaims: ["exp", "sub"],
      });
      payload = result.payload;
    } else {
      return null;
    }
  } catch {
    return null;
  }
  const sub = payload.sub;
  if (!sub || typeof sub !== "string") return null;
  const email =
    typeof payload.email === "string" ? payload.email.toLowerCase() : "";
  const role =
    typeof payload.role === "string" ? payload.role : "authenticated";
  return { sub, email, role };
}

export function bearerFromHeader(header: string | undefined): string | null {
  if (!header) return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]!.toLowerCase() !== "bearer") return null;
  return parts[1]!;
}
