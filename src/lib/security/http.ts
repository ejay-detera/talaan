/**
 * Shared HTTP, Redirect, CSRF, SSRF & Error-Masking Guards
 * Mapped to OWASP Top 10:2021 (A01, A02, A03, A05, A09, A10).
 */
import crypto from "node:crypto";
import { NextResponse } from "next/server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PRIVATE_OR_METADATA_HOST_PATTERNS: RegExp[] = [
  /^localhost$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^\[?::1\]?$/,
  /^\[?fc[0-9a-f]{2}:/i,
  /^\[?fd[0-9a-f]{2}:/i,
  /^\[?fe80:/i,
  /^metadata\.google\.internal$/i,
  /^metadata$/i,
  /\.local$/i,
  /\.internal$/i,
];

/** Constant-time string equality using fixed-length SHA-256 digests (OWASP A02). */
export function safeTimingEqual(actual: string, expected: string): boolean {
  if (!actual || !expected) return false;
  const h1 = crypto.createHash("sha256").update(actual, "utf8").digest();
  const h2 = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(h1, h2);
}

/** Validates relative same-origin redirect targets to block Open Redirects (OWASP A01). */
export function validateSafeRedirect(
  nextParam: string | null | undefined,
  requestUrl: string | URL,
  fallback = "/dashboard"
): string {
  if (!nextParam) return fallback;
  const trimmed = nextParam.trim();

  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const base = new URL(requestUrl.toString());
    const resolved = new URL(trimmed, base);
    if (resolved.origin !== base.origin) {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

export function isValidUuid(value: string | null | undefined): boolean {
  return Boolean(value && UUID_REGEX.test(value.trim()));
}

/** Checks Origin/Referer against Host for state-changing requests (OWASP A01 CSRF). */
export function assertSameOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host");
  if (!host) return false;

  const expectedHost = host.split(",")[0].trim().toLowerCase();
  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");

  if (originHeader) {
    try {
      return new URL(originHeader).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  if (refererHeader) {
    try {
      return new URL(refererHeader).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  // Non-browser server/test requests without Origin/Referer rely on explicit auth/Bearer headers
  return request.headers.get("sec-fetch-site") === "same-origin" || !request.headers.get("sec-fetch-site");
}

/** Extracts normalized client IP from Vercel/proxy headers. */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim().slice(0, 64) || "unknown";
  }
  return (request.headers.get("x-real-ip") || "unknown").trim().slice(0, 64);
}

/** Validates server-side outbound URLs against SSRF (OWASP A10). */
export function assertSafeOutboundUrl(
  rawUrl: string,
  options: { allowLocalhostInDev?: boolean } = {}
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid outbound endpoint URL.");
  }

  const isDev = process.env.NODE_ENV !== "production";
  const host = parsed.hostname.toLowerCase();

  if (options.allowLocalhostInDev && isDev && (host === "localhost" || host === "127.0.0.1")) {
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Outbound URL must use HTTP(S).");
    }
    return parsed;
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Outbound endpoint must use HTTPS.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Outbound endpoint must not embed credentials.");
  }

  for (const pattern of PRIVATE_OR_METADATA_HOST_PATTERNS) {
    if (pattern.test(host)) {
      throw new Error("Outbound endpoint targets a restricted network host.");
    }
  }

  return parsed;
}

/** Returns a sanitized JSON error envelope without leaking stack/DB internals (OWASP A05/A09). */
export function safeErrorResponse(
  code: string,
  publicMessage: string,
  status: number,
  logContext?: { route: string; err?: unknown }
): NextResponse {
  if (logContext) {
    const errName =
      logContext.err instanceof Error ? logContext.err.name : typeof logContext.err;
    console.error(
      JSON.stringify({
        level: "error",
        route: logContext.route,
        code,
        status,
        errorName: errName,
      })
    );
  }

  return NextResponse.json(
    { error: { code, message: publicMessage } },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
