export function renderInterstitial(
  title: string,
  body: string,
  button: string,
  actionPath: string,
  token: string,
): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:2rem;background:#fafafa;color:#111}
.card{max-width:480px;margin:4rem auto;padding:2rem;background:#fff;border:1px solid #e5e5e5;border-radius:8px}
button{font:inherit;padding:.6rem 1.2rem;border:0;border-radius:4px;background:#111;color:#fff;cursor:pointer}
h1{margin:0 0 .5rem;font-size:1.25rem}
p{margin:0 0 1rem;color:#444}
</style>
</head><body>
<main class="card">
<h1>${esc(title)}</h1>
<p>${esc(body)}</p>
<form method="POST" action="${esc(actionPath)}">
<input type="hidden" name="token" value="${esc(token)}">
<button type="submit">${esc(button)}</button>
</form>
</main>
</body></html>`;
}

export function renderError(msg: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!doctype html><html><body><main><h1>Sorry</h1><p>${esc(msg)}</p></main></body></html>`;
}
