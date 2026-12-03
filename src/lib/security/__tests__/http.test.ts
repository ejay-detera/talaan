import { describe, it, expect } from "vitest";
import {
  safeTimingEqual,
  validateSafeRedirect,
  isValidUuid,
  assertSameOrigin,
  assertSafeOutboundUrl,
  safeErrorResponse,
} from "../http";

describe("HTTP & SSRF security helpers (OWASP A01/A02/A05/A10)", () => {
  it("compares secrets in constant time", () => {
    expect(safeTimingEqual("secret-token-123", "secret-token-123")).toBe(true);
    expect(safeTimingEqual("secret-token-123", "secret-token-124")).toBe(false);
    expect(safeTimingEqual("short", "much-longer-token")).toBe(false);
    expect(safeTimingEqual("", "")).toBe(false);
  });

  it("blocks open redirects including protocol-relative and backslash payloads (OWASP A01)", () => {
    const base = "https://talaan.vercel.app/auth/confirm";
    expect(validateSafeRedirect("/dashboard", base)).toBe("/dashboard");
    expect(validateSafeRedirect("/reset-password?step=1", base)).toBe("/reset-password?step=1");
    expect(validateSafeRedirect("//evil.com/phish", base)).toBe("/dashboard");
    expect(validateSafeRedirect("/\\evil.com", base)).toBe("/dashboard");
    expect(validateSafeRedirect("https://evil.com/steal", base)).toBe("/dashboard");
    expect(validateSafeRedirect("javascript:alert(1)", base)).toBe("/dashboard");
    expect(validateSafeRedirect("/dashboard\r\nSet-Cookie: a=1", base)).toBe("/dashboard");
    expect(validateSafeRedirect(null, base)).toBe("/dashboard");
  });

  it("validates UUID strings strictly", () => {
    expect(isValidUuid("c9d8e7f6-5a4b-4c3d-8e2f-1a0b9c8d7e6f")).toBe(true);
    expect(isValidUuid("not-a-uuid")).toBe(false);
    expect(isValidUuid("11111111-1111-1111-1111-111111111111' OR '1'='1")).toBe(false);
    expect(isValidUuid("")).toBe(false);
  });

  it("enforces same-origin on state-changing requests (OWASP A01 CSRF)", () => {
    const sameOriginReq = new Request("https://talaan.vercel.app/api/customers", {
      method: "POST",
      headers: {
        host: "talaan.vercel.app",
        origin: "https://talaan.vercel.app",
      },
    });
    expect(assertSameOrigin(sameOriginReq)).toBe(true);

    const crossOriginReq = new Request("https://talaan.vercel.app/api/customers", {
      method: "POST",
      headers: {
        host: "talaan.vercel.app",
        origin: "https://evil.example",
      },
    });
    expect(assertSameOrigin(crossOriginReq)).toBe(false);

    const getReq = new Request("https://talaan.vercel.app/api/customers", {
      method: "GET",
    });
    expect(assertSameOrigin(getReq)).toBe(true);
  });

  it("blocks SSRF private IPs, metadata endpoints, and non-HTTPS URLs (OWASP A10)", () => {
    expect(assertSafeOutboundUrl("https://smsapiph.onrender.com/api/v1/send/sms").hostname).toBe(
      "smsapiph.onrender.com"
    );
    expect(() => assertSafeOutboundUrl("http://smsapiph.onrender.com/api/v1/send/sms")).toThrow();
    expect(() => assertSafeOutboundUrl("https://169.254.169.254/latest/meta-data")).toThrow();
    expect(() => assertSafeOutboundUrl("https://127.0.0.1:8080/v1")).toThrow();
    expect(() => assertSafeOutboundUrl("https://10.0.0.5/internal")).toThrow();
    expect(() => assertSafeOutboundUrl("https://192.168.1.10/admin")).toThrow();
    expect(() => assertSafeOutboundUrl("https://[::1]/v1")).toThrow();
    expect(() => assertSafeOutboundUrl("https://metadata.google.internal/computeMetadata")).toThrow();
  });

  it("returns sanitized error responses with Cache-Control: no-store (OWASP A05)", async () => {
    const res = safeErrorResponse("INTERNAL_ERROR", "Something went wrong.", 500, {
      route: "/api/test",
      err: new Error("Postgres relation public.secret_table violates FK"),
    });
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong." },
    });
  });
});
