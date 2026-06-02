import { describe, expect, it } from "vitest";
import {
  PURPOSE_CONFIRM,
  PURPOSE_UNSUBSCRIBE,
  TokenSigner,
  hashRawToken,
  newConfirmToken,
} from "./tokens.js";

describe("TokenSigner", () => {
  const key = "a".repeat(32);
  const signer = new TokenSigner(key);

  it("round-trips confirm purpose with raw subject", () => {
    const { raw } = newConfirmToken();
    const exp = new Date(Date.now() + 3600_000);
    const tok = signer.issue(PURPOSE_CONFIRM, raw, exp);
    const subject = signer.verify(tok, PURPOSE_CONFIRM);
    expect(subject.equals(raw)).toBe(true);
    expect(hashRawToken(subject).equals(hashRawToken(raw))).toBe(true);
  });

  it("rejects wrong purpose", () => {
    const { raw } = newConfirmToken();
    const tok = signer.issue(PURPOSE_CONFIRM, raw, new Date(Date.now() + 3600_000));
    expect(() => signer.verify(tok, PURPOSE_UNSUBSCRIBE)).toThrow();
  });

  it("rejects expired tokens", () => {
    const { raw } = newConfirmToken();
    const tok = signer.issue(PURPOSE_CONFIRM, raw, new Date(Date.now() - 1000));
    expect(() => signer.verify(tok, PURPOSE_CONFIRM)).toThrow(/expired/i);
  });
});
