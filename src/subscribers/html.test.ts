import { describe, expect, it } from "vitest";
import { renderError, renderInterstitial } from "./html.js";

describe("renderInterstitial", () => {
  it("escapes HTML in user-controlled strings", () => {
    const html = renderInterstitial(
      "<script>",
      "body",
      "btn",
      "/v1/subscribers/confirm",
      'tok"onclick',
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('value="tok&quot;onclick"');
  });

  it("uses POST form to action path", () => {
    const html = renderInterstitial(
      "Confirm",
      "body",
      "OK",
      "/v1/subscribers/confirm",
      "signed-token",
    );
    expect(html).toContain('method="POST"');
    expect(html).toContain('action="/v1/subscribers/confirm"');
    expect(html).toContain('value="signed-token"');
  });
});

describe("renderError", () => {
  it("escapes message", () => {
    expect(renderError("<bad>")).toContain("&lt;bad&gt;");
  });
});
