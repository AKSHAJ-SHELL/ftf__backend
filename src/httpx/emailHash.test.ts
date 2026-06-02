import { describe, expect, it, beforeEach } from "vitest";
import { hashEmail, hashEmailBytes, initEmailHashKey } from "./emailHash.js";

describe("email hash", () => {
  beforeEach(() => {
    initEmailHashKey("test-hash-key-32-bytes-minimum!!");
  });

  it("normalizes email case and whitespace", () => {
    expect(hashEmail("  User@Example.COM ")).toBe(hashEmail("user@example.com"));
  });

  it("returns stable hex and buffer forms", () => {
    const hex = hashEmail("a@b.co");
    const buf = hashEmailBytes("a@b.co");
    expect(hex).toHaveLength(64);
    expect(buf).toHaveLength(32);
    expect(Buffer.from(hex, "hex").equals(buf)).toBe(true);
  });
});
