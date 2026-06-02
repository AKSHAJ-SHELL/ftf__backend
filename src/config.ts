import { config as loadDotenv } from "dotenv";
import { z } from "zod";

loadDotenv();

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(8080),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    DATABASE_URL: z.string().min(1),
    DATABASE_URL_SERVICE_ROLE: z.string().min(1),
    POOL_MAX_CONNS: z.coerce.number().int().positive().default(10),
    SUPABASE_PROJECT_REF: z.string().min(1),
    SUPABASE_JWT_SECRET: z.string().optional(),
    SUPABASE_JWKS_URL: z.string().url().optional(),
    RESEND_API_KEY: z.string().optional(),
    RESEND_FROM_ADDRESS: z.string().min(1),
    APP_BASE_URL: z.string().url(),
    TOKEN_SIGNING_KEY: z.string().min(32),
    EMAIL_HASH_KEY: z.string().min(32),
    ALLOWED_ORIGINS: z.string().min(1),
    TRUSTED_PROXY_CIDRS: z.string().optional(),
    RATE_LIMIT_SUBSCRIBERS_PER_MIN: z.coerce.number().int().positive().default(10),
    RATE_LIMIT_CONFIRM_PER_MIN: z.coerce.number().int().positive().default(30),
    RATE_LIMIT_DEFAULT_PER_MIN: z.coerce.number().int().positive().default(60),
    WORKER_CONCURRENCY: z.coerce.number().int().positive().default(2),
    OUTBOUND_EMAIL_RPS: z.coerce.number().int().positive().default(5),
    MAX_DAILY_EMAILS: z.coerce.number().int().positive().default(5000),
    SUBSCRIBE_EMAIL_THROTTLE_SEC: z.coerce.number().int().nonnegative().default(600),
    UNSUBSCRIBE_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(365),
    CONFIRM_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  })
  .refine((e) => e.SUPABASE_JWT_SECRET || e.SUPABASE_JWKS_URL, {
    message: "Set SUPABASE_JWT_SECRET or SUPABASE_JWKS_URL",
  })
  .refine((e) => !(e.SUPABASE_JWT_SECRET && e.SUPABASE_JWKS_URL), {
    message: "Set only one of SUPABASE_JWT_SECRET or SUPABASE_JWKS_URL",
  });

export type Config = z.infer<typeof envSchema> & {
  allowedOrigins: string[];
  trustedProxyCidrs: string[];
};

function splitCsv(s: string): string[] {
  return s
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  const origins = splitCsv(parsed.ALLOWED_ORIGINS);
  if (origins.length === 0 || origins.includes("*")) {
    throw new Error("ALLOWED_ORIGINS must be a non-empty list without '*'");
  }
  return {
    ...parsed,
    allowedOrigins: origins,
    trustedProxyCidrs: splitCsv(parsed.TRUSTED_PROXY_CIDRS ?? ""),
  };
}
