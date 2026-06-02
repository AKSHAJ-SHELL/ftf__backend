import { createHmac, randomBytes, timingSafeEqual, createHash } from "node:crypto";

export const PURPOSE_CONFIRM = 1;
export const PURPOSE_UNSUBSCRIBE = 2;

const HEADER_LEN = 18; // version(1) + purpose(1) + issued(8) + expires(8)
const MAC_LEN = 32;

export class TokenSigner {
  private readonly key: Buffer;

  constructor(signingKey: string) {
    this.key = Buffer.from(signingKey, "utf8");
    if (this.key.length < 32) {
      throw new Error("TOKEN_SIGNING_KEY must be at least 32 bytes");
    }
  }

  issue(purpose: number, subject: Buffer, expiresAt: Date | null): string {
    const payload = Buffer.alloc(HEADER_LEN + subject.length);
    payload[0] = 1; // version
    payload[1] = purpose;
    const issued = Math.floor(Date.now() / 1000);
    payload.writeBigUInt64BE(BigInt(issued), 2);
    const exp =
      expiresAt && expiresAt.getTime() > 0
        ? Math.floor(expiresAt.getTime() / 1000)
        : 0;
    payload.writeBigUInt64BE(BigInt(exp), 10);
    subject.copy(payload, HEADER_LEN);

    const mac = createHmac("sha256", this.key).update(payload).digest();
    return Buffer.concat([payload, mac]).toString("base64url");
  }

  verify(token: string, expectedPurpose: number): Buffer {
    const raw = Buffer.from(token, "base64url");
    if (raw.length < HEADER_LEN + MAC_LEN) {
      throw new Error("invalid token");
    }
    const payload = raw.subarray(0, raw.length - MAC_LEN);
    const sig = raw.subarray(raw.length - MAC_LEN);
    const expectedSig = createHmac("sha256", this.key).update(payload).digest();
    if (sig.length !== expectedSig.length || !timingSafeEqual(sig, expectedSig)) {
      throw new Error("bad signature");
    }
    if (payload[0] !== 1) throw new Error("bad version");
    if (payload[1] !== expectedPurpose) throw new Error("purpose mismatch");
    const exp = Number(payload.readBigUInt64BE(10));
    if (exp !== 0 && Math.floor(Date.now() / 1000) > exp) {
      throw new Error("expired");
    }
    return payload.subarray(HEADER_LEN);
  }
}

export function newConfirmToken(): { raw: Buffer; hash: Buffer } {
  const raw = randomBytes(32);
  const hash = createHash("sha256").update(raw).digest();
  return { raw, hash };
}

export function hashRawToken(raw: Buffer): Buffer {
  return createHash("sha256").update(raw).digest();
}
