import type { ConfirmEmailPayload } from "./kinds.js";

export function confirmEmailSubject(): string {
  return "Confirm your subscription";
}

export function confirmEmailHtml(p: ConfirmEmailPayload): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  return `<!doctype html>
<html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>Thanks for signing up. Please confirm your email:</p>
<p><a href="${esc(p.confirm_url)}">Confirm subscription</a></p>
<p style="color:#666;font-size:14px">If you did not request this, you can ignore this email or <a href="${esc(p.unsubscribe_url)}">unsubscribe</a>.</p>
</body></html>`;
}

export function confirmEmailText(p: ConfirmEmailPayload): string {
  return `Thanks for signing up. Confirm your subscription:\n${p.confirm_url}\n\nIf you did not request this, ignore this email or unsubscribe:\n${p.unsubscribe_url}`;
}
