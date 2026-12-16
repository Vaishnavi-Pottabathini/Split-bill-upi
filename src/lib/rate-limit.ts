// A tiny in-memory "sliding window" rate limiter: at most `limit` requests per
// `windowMs` for each key (we use the caller's IP address).
//
// Honest limitation: memory is per server instance. On Vercel, several instances
// may run at once, so the real limit is a bit looser. That's fine to protect a
// free Gemini quota from casual abuse; a shared store (e.g. Redis) is the
// production-grade upgrade.

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const hits = new Map<string, number[]>();

  return function check(key: string, now: number = Date.now()): RateLimitResult {
    const windowStart = now - windowMs;
    const recent = (hits.get(key) ?? []).filter((time) => time > windowStart);

    if (recent.length >= limit) {
      hits.set(key, recent);
      const retryAfterMs = recent[0] + windowMs - now;
      return { allowed: false, remaining: 0, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
    }

    recent.push(now);
    hits.set(key, recent);

    // Forget idle IPs now and then so the map can't grow forever.
    if (hits.size > 5_000) {
      for (const [k, times] of hits) {
        if (times[times.length - 1] <= windowStart) hits.delete(k);
      }
    }

    return { allowed: true, remaining: limit - recent.length, retryAfterSeconds: 0 };
  };
}

/** Best-effort client IP. Vercel and most proxies set x-forwarded-for. */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "local";
}