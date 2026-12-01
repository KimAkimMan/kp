import type { NextRequest } from "next/server";
type Entry = { failures: number; resetAt: number };
const WINDOW_MS = 60 * 60 * 1000;
const MAX_FAILURES = 5;
const MAX_TRACKED_KEYS = 10_000;
const CLEANUP_INTERVAL_MS = 60_000;
const SATURATED_RETRY_AFTER_SECONDS = 60;
const entries = new Map<string, Entry>();
const LOGIN_IP_WINDOW_MS = 60_000;
const LOGIN_IP_MAX_ATTEMPTS = 60;
const loginIpAttempts = new Map<string, Entry>();
let lastCleanupAt = 0;

function cleanupExpired(now: number) {
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) return;
  for (const [key, entry] of entries) {
    if (now >= entry.resetAt) entries.delete(key);
  }
  for (const [key, entry] of loginIpAttempts) {
    if (now >= entry.resetAt) loginIpAttempts.delete(key);
  }
  lastCleanupAt = now;
}

// CATATAN KEAMANAN: x-forwarded-for dapat dipalsukan klien. Header ini hanya
// aman dipakai jika aplikasi berjalan di balik reverse proxy tepercaya yang
// sudah menyaring/menimpa x-forwarded-for dengan IP socket sebenarnya.
// Jika berjalan langsung di internet tanpa proxy tepercaya, gunakan IP socket
// asli daripada header ini.
function loginIp(request: NextRequest): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

function key(request: NextRequest, email: string): string {
  return `${loginIp(request)}:${email.trim().toLowerCase()}`;
}

export const loginRateLimiter = {
  async check(request: NextRequest, email: string) {
    const now = Date.now();
    cleanupExpired(now);
    const ip = loginIp(request);
    let attempts = loginIpAttempts.get(ip);
    if (!attempts || attempts.resetAt <= now) {
      if (!attempts && loginIpAttempts.size >= MAX_TRACKED_KEYS) {
        const oldest = loginIpAttempts.keys().next().value;
        if (oldest !== undefined) loginIpAttempts.delete(oldest);
      }
      attempts = { failures: 0, resetAt: now + LOGIN_IP_WINDOW_MS };
      loginIpAttempts.set(ip, attempts);
    }
    if (attempts.failures >= LOGIN_IP_MAX_ATTEMPTS) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((attempts.resetAt - now) / 1000)) };
    }
    // Hitung semua percobaan sebelum validasi password, bukan hanya kegagalan.
    attempts.failures += 1;
    const entry = entries.get(key(request, email));
    if (!entry || entry.resetAt <= now) {
      if (entry) entries.delete(key(request, email));
      return { allowed: true, retryAfterSeconds: 0 };
    }
    return {
      allowed: entry.failures < MAX_FAILURES,
      retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000),
    };
  },
  async recordFailure(request: NextRequest, email: string) {
    const now = Date.now();
    cleanupExpired(now);
    const rateLimitKey = key(request, email);
    const current = entries.get(rateLimitKey);
    if (!current && entries.size >= MAX_TRACKED_KEYS) {
      // Kapasitas penuh tidak boleh mengunci semua pengguna baru. Buang entri
      // tertua; limiter per-IP tetap membatasi pembanjiran alamat email.
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }
    const entry = !current || current.resetAt <= now
      ? { failures: 1, resetAt: now + WINDOW_MS }
      : { failures: current.failures + 1, resetAt: current.resetAt };
    entries.set(rateLimitKey, entry);
  },
  async clear(request: NextRequest, email: string) {
    entries.delete(key(request, email));
  },
};

// Rate limiter untuk operasi mutasi sensitif (claim, complete, verify).
// Berbasis jumlah request per window waktu per user + IP.
const OPERATION_WINDOW_MS = 60 * 1000; // 1 menit
const OPERATION_MAX_REQUESTS = 60; // 60 request per menit
const operationEntries = new Map<string, { count: number; resetAt: number }>();
let lastOperationCleanupAt = 0;

function operationKey(request: NextRequest, userId: number | string): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return `op:${forwarded}:${userId}`;
}

function cleanupOperationExpired(now: number) {
  if (now - lastOperationCleanupAt < CLEANUP_INTERVAL_MS) return;
  for (const [key, entry] of operationEntries) {
    if (now >= entry.resetAt) operationEntries.delete(key);
  }
  lastOperationCleanupAt = now;
}

export const operationRateLimiter = {
  async check(request: NextRequest, userId: number | string) {
    const now = Date.now();
    cleanupOperationExpired(now);
    const rateLimitKey = operationKey(request, userId);
    const current = operationEntries.get(rateLimitKey);
    if (!current || current.resetAt <= now) {
      if (current) operationEntries.delete(rateLimitKey);
      if (operationEntries.size >= MAX_TRACKED_KEYS) {
        return {
          allowed: false,
          retryAfterSeconds: Math.ceil((SATURATED_RETRY_AFTER_SECONDS * 1000) / 1000),
        };
      }
      operationEntries.set(rateLimitKey, { count: 1, resetAt: now + OPERATION_WINDOW_MS });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (current.count >= OPERATION_MAX_REQUESTS) {
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil((current.resetAt - now) / 1000),
      };
    }
    current.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  },
};
