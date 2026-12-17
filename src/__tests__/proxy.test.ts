import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";

const mockGetUser = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

describe("Next.js 16 proxy.ts perimeter (OWASP A01 / A07 — T-013)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  });

  it("blocks cross-origin POST requests to /api/* with 403 ORIGIN_MISMATCH", async () => {
    const req = new NextRequest("https://talaan.vercel.app/api/customers", {
      method: "POST",
      headers: {
        host: "talaan.vercel.app",
        origin: "https://attacker.example",
      },
    });

    const res = await proxy(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe("ORIGIN_MISMATCH");
  });

  it("allows same-origin POST requests to /api/*", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: "user-1" } } });
    const req = new NextRequest("https://talaan.vercel.app/api/customers", {
      method: "POST",
      headers: {
        host: "talaan.vercel.app",
        origin: "https://talaan.vercel.app",
      },
    });

    const res = await proxy(req);
    expect(res.status).toBe(200);
  });

  it("redirects unauthenticated visitors on /dashboard to /login?error=session_expired", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const req = new NextRequest("https://talaan.vercel.app/dashboard");

    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://talaan.vercel.app/login?error=session_expired"
    );
  });

  it("allows authenticated users onto /dashboard", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: "user-1" } } });
    const req = new NextRequest("https://talaan.vercel.app/dashboard");

    const res = await proxy(req);
    expect(res.status).toBe(200);
  });

  it("redirects unauthenticated visitors on /admin to /login?error=session_expired", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const req = new NextRequest("https://talaan.vercel.app/admin/backups");

    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://talaan.vercel.app/login?error=session_expired"
    );
  });

  it("redirects unauthenticated visitors on /inventory to /login?error=session_expired", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const req = new NextRequest("https://talaan.vercel.app/inventory");

    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://talaan.vercel.app/login?error=session_expired"
    );
  });

  it("blocks cross-origin POST requests to /api/admin/* with 403 ORIGIN_MISMATCH", async () => {
    const req = new NextRequest(
      "https://talaan.vercel.app/api/admin/backups/sample.talaan.enc/download",
      {
        method: "POST",
        headers: {
          host: "talaan.vercel.app",
          origin: "https://evil.example",
        },
      }
    );

    const res = await proxy(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe("ORIGIN_MISMATCH");
  });
});
