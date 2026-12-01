import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { getTrustedClientIp } from "@/lib/http/client-ip";
import { getRateLimitStore } from "./rate-limit-store";

const FAILURE_WINDOW_MS = 60 * 60 * 1000;
const MAX_FAILURES = 5;

function ipAttemptLimit(): number {
  const value = Number(process.env.LOGIN_IP_MAX_ATTEMPTS ?? 60);
  if (!Number.isSafeInteger(value) || value < 1 || value > 10_000) {
    throw new Error("LOGIN_IP_MAX_ATTEMPTS harus berupa bilangan bulat 1–10000.");
  }
  return value;
}
function accountKey(email: string): string {
  // Bounded, unambiguous keys; do not store raw email/PII in shared stores.
  const digest = createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  return `login:account:${digest}`;
}
function failureKey(request: NextRequest, email: string): string {
  return `login:failure:${getTrustedClientIp(request)}:${accountKey(email)}`;
}

export const loginRateLimiter = {
  async check(request: NextRequest, email: string) {
    const store = getRateLimitStore();
    const aggregate = await store.consume(`login:ip:${getTrustedClientIp(request)}`, ipAttemptLimit(), 60_000);
    if (!aggregate.allowed) return aggregate;
    const account = await store.check(accountKey(email), MAX_FAILURES);
    if (!account.allowed) return account;
    return store.check(failureKey(request, email), MAX_FAILURES);
  },
  async recordFailure(request: NextRequest, email: string) {
    const store = getRateLimitStore();
    // Global account budget prevents rotating trusted client IPs to brute force
    // one account. Preserve the existing five-failure / one-hour threshold.
    await store.consume(accountKey(email), MAX_FAILURES, FAILURE_WINDOW_MS);
    await store.consume(failureKey(request, email), MAX_FAILURES, FAILURE_WINDOW_MS);
  },
  async clear(request: NextRequest, email: string) {
    const store = getRateLimitStore();
    await store.delete(accountKey(email));
    await store.delete(failureKey(request, email));
  },
};

export const operationRateLimiter = {
  async check(_request: NextRequest, userId: number | string) {
    // Authenticated users cannot obtain a fresh budget by rotating IP headers
    // or networks. Different users behind one office NAT retain their budgets.
    return getRateLimitStore().consume(`operation:user:${userId}`, 60, 60_000);
  },
};
