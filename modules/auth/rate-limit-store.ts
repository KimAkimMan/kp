export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };
type Entry = { count: number; resetAt: number };

/**
 * A shared implementation MUST make consume atomic (increment + expiry + check),
 * e.g. a Redis Lua script. Install the same shared backend in EVERY worker via
 * setRateLimitStore at startup. The default below is single-process ONLY.
 */
export interface RateLimitStore {
  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
  check(key: string, limit: number): Promise<RateLimitResult>;
  delete(key: string): Promise<void>;
}

export class MemoryRateLimitStore implements RateLimitStore {
  private entries = new Map<string, Entry>();
  private lastCleanupAt = 0;
  constructor(private readonly maxKeys = 30_000) {
    if (!Number.isSafeInteger(maxKeys) || maxKeys < 1) throw new Error("Kapasitas limiter tidak valid.");
  }
  private current(key: string, now: number) {
    const entry = this.entries.get(key);
    if (entry && entry.resetAt <= now) { this.entries.delete(key); return undefined; }
    return entry;
  }
  private result(entry: Entry | undefined, limit: number, now: number): RateLimitResult {
    const allowed = !entry || entry.count < limit;
    return { allowed, retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((entry!.resetAt - now) / 1000)) };
  }
  async check(key: string, limit: number) { const now = Date.now(); return this.result(this.current(key, now), limit, now); }
  async consume(key: string, limit: number, windowMs: number) {
    const now = Date.now();
    if (now - this.lastCleanupAt >= 60_000) {
      for (const [k, entry] of this.entries) if (entry.resetAt <= now) this.entries.delete(k);
      this.lastCleanupAt = now;
    }
    let entry = this.current(key, now);
    const result = this.result(entry, limit, now);
    if (!result.allowed) return result;
    if (!entry) {
      // Bounded memory without a global capacity-denial for unrelated users.
      // Eviction can weaken throttling under distributed cardinality attacks;
      // use a sized shared store plus ingress limits in multi-instance production.
      if (this.entries.size >= this.maxKeys) {
        const oldest = this.entries.keys().next().value;
        if (oldest !== undefined) this.entries.delete(oldest);
      }
      entry = { count: 0, resetAt: now + windowMs };
      this.entries.set(key, entry);
    }
    entry.count++;
    return result;
  }
  async delete(key: string) { this.entries.delete(key); }
}
let store: RateLimitStore = new MemoryRateLimitStore();
export function getRateLimitStore(): RateLimitStore { return store; }
export function setRateLimitStore(next: RateLimitStore) { store = next; }
