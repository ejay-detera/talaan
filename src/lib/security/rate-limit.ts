/**
 * Serverless-Safe Rate Limiter (OWASP A04)
 *
 * Uses Supabase Postgres RPC `public.check_rate_limit` via service_role so limits
 * persist across Vercel serverless isolates without extra Redis infrastructure.
 * Fails closed in production if service_role is missing; uses an in-memory window
 * strictly in local dev/test environments.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export interface RateLimitPolicy {
  limit: number;
  windowSeconds: number;
}

export const RATE_LIMITS = {
  extract: { limit: 10, windowSeconds: 600 },
  send_sms: { limit: 5, windowSeconds: 900 },
  draft_reminder: { limit: 20, windowSeconds: 600 },
  ask: { limit: 30, windowSeconds: 600 },
  export: { limit: 10, windowSeconds: 600 },
  demo_auth: { limit: 5, windowSeconds: 3600 },
  image_read: { limit: 60, windowSeconds: 60 },
  admin_read: { limit: 60, windowSeconds: 60 },
  admin_backup_download: { limit: 5, windowSeconds: 600 },
} as const satisfies Record<string, RateLimitPolicy>;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

// shortcut: in-memory Map fallback only used in local dev/test when SUPABASE_SERVICE_ROLE_KEY is unset; Vercel production fails closed unless Postgres RPC is configured
const localBuckets = new Map<string, { count: number; resetAtMs: number }>();

export function resetLocalRateLimits(): void {
  localBuckets.clear();
}

function checkLocalRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): RateLimitResult {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const existing = localBuckets.get(key);

  if (!existing || now >= existing.resetAtMs) {
    localBuckets.set(key, { count: 1, resetAtMs: now + windowMs });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: 0,
  };
}

export async function checkRateLimit(params: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<RateLimitResult> {
  const { key, limit, windowSeconds } = params;
  const hasServiceRole = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("dummy")
  );

  if (!hasServiceRole) {
    if (process.env.NODE_ENV === "production") {
      console.error(
        JSON.stringify({
          level: "error",
          module: "rate-limit",
          message: "Missing SUPABASE_SERVICE_ROLE_KEY in production; failing closed.",
        })
      );
      return { allowed: false, remaining: 0, retryAfterSeconds: 60 };
    }
    return checkLocalRateLimit(key, limit, windowSeconds);
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("check_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });

    if (error || !data || typeof data !== "object") {
      if (process.env.NODE_ENV === "production") {
        console.error(
          JSON.stringify({ level: "error", module: "rate-limit", code: "RPC_FAILED" })
        );
        return { allowed: false, remaining: 0, retryAfterSeconds: 30 };
      }
      return checkLocalRateLimit(key, limit, windowSeconds);
    }

    const row = data as {
      allowed?: boolean;
      remaining?: number;
      retry_after_seconds?: number;
    };

    return {
      allowed: Boolean(row.allowed),
      remaining: Number(row.remaining ?? 0),
      retryAfterSeconds: Number(row.retry_after_seconds ?? 0),
    };
  } catch {
    if (process.env.NODE_ENV === "production") {
      return { allowed: false, remaining: 0, retryAfterSeconds: 30 };
    }
    return checkLocalRateLimit(key, limit, windowSeconds);
  }
}

export function rateLimitExceededResponse(retryAfterSeconds: number): NextResponse {
  const retry = Math.max(1, Math.ceil(retryAfterSeconds));
  return NextResponse.json(
    {
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests. Please wait before trying again.",
      },
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retry),
        "Cache-Control": "no-store",
      },
    }
  );
}
