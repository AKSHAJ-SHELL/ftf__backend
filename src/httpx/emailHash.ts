import { createHmac } from "node:crypto";

let emailHashKey: Buffer | null = null;

export function initEmailHashKey(key: string): void {
  emailHashKey = Buffer.from(key, "utf8");
}

export function hashEmail(email: string): string {
  if (!emailHashKey) throw new Error("email hash key not initialized");
  return createHmac("sha256", emailHashKey)
    .update(email.trim().toLowerCase())
    .digest("hex");
}

export function hashEmailBytes(email: string): Buffer {
  if (!emailHashKey) throw new Error("email hash key not initialized");
  return createHmac("sha256", emailHashKey)
    .update(email.trim().toLowerCase())
    .digest();
}
