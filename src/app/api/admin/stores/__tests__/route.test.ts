import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mockRequireAdminUser = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockListAllUserStores = vi.fn();

vi.mock("@/lib/security/admin-auth", () => ({
  requireAdminUser: (...args: unknown[]) => mockRequireAdminUser(...args),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  RATE_LIMITS: { admin_read: { limit: 60, windowSeconds: 60 } },
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  rateLimitExceededResponse: (retry: number) =>
    NextResponse.json({ error: { code: "RATE_LIMITED" } }, { status: 429, headers: { "Retry-After": String(retry) } }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => ({})),
}));

vi.mock("@/services/admin/ledgers", () => ({
  listAllUserStores: (...args: unknown[]) => mockListAllUserStores(...args),
}));

import * as StoresRoute from "../route";

describe("GET /api/admin/stores (T-024)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdminUser.mockResolvedValue({
      ok: true,
      user: { id: "admin-1", email: "edetera41@gmail.com" },
    });
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 59, retryAfterSeconds: 0 });
    mockListAllUserStores.mockResolvedValue([]);
  });

  it("exposes strictly read-only GET handler", () => {
    expect("POST" in StoresRoute).toBe(false);
    expect("PATCH" in StoresRoute).toBe(false);
    expect("DELETE" in StoresRoute).toBe(false);
  });

  it("rejects non-admin users with 403", async () => {
    mockRequireAdminUser.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: { code: "FORBIDDEN" } }, { status: 403 }),
    });
    const res = await StoresRoute.GET();
    expect(res.status).toBe(403);
  });

  it("returns all stores with Cache-Control: no-store", async () => {
    mockListAllUserStores.mockResolvedValueOnce([{ id: "store-1", name: "Rosa" }]);
    const res = await StoresRoute.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = await res.json();
    expect(json.stores).toHaveLength(1);
  });
});

// Touch unused import cleanly if needed by lint
void NextRequest;
