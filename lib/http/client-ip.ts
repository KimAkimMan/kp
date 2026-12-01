import { isIP } from "node:net";

/**
 * Default: no proxy headers are trusted. NextRequest exposes no peer socket IP,
 * so unconfigured requests share a conservative "unknown" bucket.
 * Enable ONLY behind an ingress which overwrites this header with ONE client IP
 * and blocks direct access to the app. Multi-hop forwarded chains are rejected.
 */
export function getTrustedClientIp(request: Pick<Request, "headers">): string {
  const header = process.env.TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (!header) return "unknown";
  if (!["x-forwarded-for", "x-real-ip", "cf-connecting-ip"].includes(header)) {
    throw new Error("TRUSTED_CLIENT_IP_HEADER tidak didukung.");
  }
  const value = request.headers.get(header)?.trim();
  if (!value || !isIP(value)) return "unknown";
  // Normalize IPv6 spellings so one client cannot acquire alternate buckets.
  return isIP(value) === 6 ? new URL(`http://[${value}]/`).hostname.slice(1, -1) : value;
}
