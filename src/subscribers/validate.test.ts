import { describe, expect, it } from "vitest";
import { normalizeEmail, sanitizeSource } from "./validate.js";

describe("normalizeEmail", () => {
  it("accepts valid emails", () => {
    expect(normalizeEmail("  User@Example.COM ")).toEqual({
      email: "user@example.com",
    });
  });

  it("rejects invalid", () => {
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail("")).toBeNull();
  });
});

describe("sanitizeSource", () => {
  it("strips unsafe chars", () => {
    expect(sanitizeSource("  landing-page! ")).toBe("landing-page");
  });
});
