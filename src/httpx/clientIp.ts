import type { Request } from "express";

function parseCidr(cidrs: string[]): ((ip: string) => boolean)[] {
  return cidrs.map((cidr) => {
    const [base, bits] = cidr.split("/");
    const mask = bits ? parseInt(bits, 10) : base.includes(":") ? 128 : 32;
    const parts = base.split(".").map(Number);
    return (ip: string) => {
      if (!ip.includes(".")) return false;
      const ipParts = ip.split(".").map(Number);
      if (ipParts.length !== 4 || parts.length !== 4) return false;
      const ipNum =
        (ipParts[0]! << 24) | (ipParts[1]! << 16) | (ipParts[2]! << 8) | ipParts[3]!;
      const baseNum =
        (parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!;
      const m = mask === 0 ? 0 : (~0 << (32 - mask)) >>> 0;
      return (ipNum & m) === (baseNum & m);
    };
  });
}

let trustedMatchers: ((ip: string) => boolean)[] = [];

export function initTrustedProxies(cidrs: string[]): void {
  trustedMatchers = parseCidr(cidrs);
}

function isTrusted(ip: string): boolean {
  return trustedMatchers.some((m) => m(ip));
}

export function clientIp(req: Request): string {
  const remote = req.socket.remoteAddress?.replace(/^::ffff:/, "") ?? "unknown";
  if (trustedMatchers.length === 0 || !isTrusted(remote)) {
    return remote;
  }
  const xff = req.headers["x-forwarded-for"];
  if (!xff) return remote;
  const hops = (Array.isArray(xff) ? xff[0] : xff).split(",").map((h) => h.trim());
  for (let i = hops.length - 1; i >= 0; i--) {
    const hop = hops[i]!;
    if (!isTrusted(hop)) return hop;
  }
  return hops[0] ?? remote;
}
