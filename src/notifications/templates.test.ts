import { describe, expect, it } from "vitest";
import {
  confirmEmailHtml,
  confirmEmailSubject,
  confirmEmailText,
} from "./templates.js";

describe("confirm email templates", () => {
  const payload = {
    confirm_url: "https://api.example.com/v1/subscribers/confirm?token=x",
    unsubscribe_url: "https://api.example.com/v1/subscribers/unsubscribe?token=y",
  };

  it("has a subject", () => {
    expect(confirmEmailSubject()).toBeTruthy();
  });

  it("includes both URLs in text and html", () => {
    const text = confirmEmailText(payload);
    const html = confirmEmailHtml(payload);
    expect(text).toContain(payload.confirm_url);
    expect(text).toContain(payload.unsubscribe_url);
    expect(html).toContain(payload.confirm_url);
    expect(html).toContain(payload.unsubscribe_url);
  });

  it("escapes HTML in URLs", () => {
    const dangerous = {
      confirm_url: 'https://x.com/q"><script>',
      unsubscribe_url: "https://x.com/u",
    };
    const html = confirmEmailHtml(dangerous);
    expect(html).not.toContain('"><script>');
    expect(html).toContain("&quot;");
  });
});
