import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mockRequireAdminUser = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockGetReadOnlyStoreLedger = vi.fn();
const mockRecordAuditEvent = vi.fn();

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
  getReadOnlyStoreLedger: (...args: unknown[]) => mockGetReadOnlyStoreLedger(...args),
}));

vi.mock("@/lib/security/audit", () => ({
  recordAuditEvent: (...args: unknown[]) => mockRecordAuditEvent(...args),
}));

import * as StoreDetailRoute from "../route";

const VALID_ID = "11111111-1111-4111-8111-111111111111";

describe("GET /api/admin/stores/[id] (T-024)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdminUser.mockResolvedValue({
      ok: true,
      user: { id: "admin-1", email: "edetera41@gmail.com" },
    });
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 59, retryAfterSeconds: 0 });
  });

  it("exposes strictly read-only GET handler", () => {
    expect("POST" in StoreDetailRoute).toBe(false);
    expect("PATCH" in StoreDetailRoute).toBe(false);
    expect("DELETE" in StoreDetailRoute).toBe(false);
  });

  it("rejects invalid UUID with 400", async () => {
    const res = await StoreDetailRoute.GET(
      new NextRequest("https://talaan.test/api/admin/stores/not-a-uuid"),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(res.status).toBe(400);
    expect(mockGetReadOnlyStoreLedger).not.toHaveBeenCalled();
  });

  it("returns 404 when store does not exist", async () => {
    mockGetReadOnlyStoreLedger.mockResolvedValueOnce(null);
    const res = await StoreDetailRoute.GET(
      new NextRequest(`https://talaan.test/api/admin/stores/${VALID_ID}`),
      { params: Promise.resolve({ id: VALID_ID }) }
    );
    expect(res.status).toBe(404);
  });

  it("returns read-only store ledger and audits admin_store_viewed", async () => {
    mockGetReadOnlyStoreLedger.mockResolvedValueOnce({
      store: { id: VALID_ID, name: "Rosa", owner_email: "rosa@talaan.test", created_at: "2026-12-01" },
      totals: { net_utang: 25, confirmed_credits: 45, confirmed_payments: 20, cash_sales: 0, confirmed_entries: 2 },
      customers: [],
      pages: [],
      entries: [],
    });

    const res = await StoreDetailRoute.GET(
      new NextRequest(`https://talaan.test/api/admin/stores/${VALID_ID}`),
      { params: Promise.resolve({ id: VALID_ID }) }
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "admin_store_viewed",
        storeId: VALID_ID,
        targetId: VALID_ID,
        status: "success",
      })
    );
  });
});
