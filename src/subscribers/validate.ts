export function normalizeEmail(input: string): { email: string } | null {
  const trimmed = input.trim();
  if (trimmed.length === 0 || trimmed.length > 254) return null;
  const match = trimmed.match(/^[^@\s]+@([^@\s]+)$/);
  if (!match) return null;
  const domain = match[1]!.toLowerCase();
  if (!domain.includes(".") || domain.includes("[") || domain.includes("]")) {
    return null;
  }
  return { email: trimmed.toLowerCase() };
}

export function sanitizeSource(s: string): string {
  return s
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 32);
}
