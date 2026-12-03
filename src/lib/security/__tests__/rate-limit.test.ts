import { describe, it, expect, beforeEach } from "vitest";
import { checkRateLimit, resetLocalRateLimits, rateLimitExceededResponse } from "../rate-limit";

describe("Rate limiting (OWASP A04)", () => {
  beforeEach(() => {
    resetLocalRateLimits();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it("allows requests within window and denies once limit is exceeded", async () => {
    const r1 = await checkRateLimit({ key: "test:user-1", limit: 2, windowSeconds: 60 });
    const r2 = await checkRateLimit({ key: "test:user-1", limit: 2, windowSeconds: 60 });
    const r3 = await checkRateLimit({ key: "test:user-1", limit: 2, windowSeconds: 60 });

    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(1);
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);
    expect(r3.allowed).toBe(false);
    expect(r3.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("isolates buckets across keys", async () => {
    await checkRateLimit({ key: "sms:user-a", limit: 1, windowSeconds: 60 });
    const blockedA = await checkRateLimit({ key: "sms:user-a", limit: 1, windowSeconds: 60 });
    const allowedB = await checkRateLimit({ key: "sms:user-b", limit: 1, windowSeconds: 60 });

    expect(blockedA.allowed).toBe(false);
    expect(allowedB.allowed).toBe(true);
  });

  it("returns 429 JSON envelope with Retry-After header", async () => {
    const res = rateLimitExceededResponse(45);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("45");
    const body = await res.json();
    expect(body.error.code).toBe("RATE_LIMITED");
  });
});
