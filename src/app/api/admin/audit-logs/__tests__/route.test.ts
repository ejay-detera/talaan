import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mockRequireAdminUser = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockListAuditLogs = vi.fn();
const mockRecordAuditEvent = vi.fn();

vi.mock("@/lib/security/admin-auth", () => ({
  requireAdminUser: (...args: unknown[]) => mockRequireAdminUser(...args),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  RATE_LIMITS: { admin_read: { limit: 60, windowSeconds: 60 } },
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  rateLimitExceededResponse: (retry: number) =>
    NextResponse.json(
      { error: { code: "RATE_LIMITED", message: "Too many requests." } },
      { status: 429, headers: { "Retry-After": String(retry) } }
    ),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => ({})),
}));

vi.mock("@/services/admin/audit-logs", () => ({
  listAuditLogs: (...args: unknown[]) => mockListAuditLogs(...args),
}));

vi.mock("@/lib/security/audit", () => ({
  recordAuditEvent: (...args: unknown[]) => mockRecordAuditEvent(...args),
}));

import { GET } from "../route";

describe("GET /api/admin/audit-logs (T-022)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdminUser.mockResolvedValue({
      ok: true,
      user: { id: "admin-1", email: "edetera41@gmail.com" },
    });
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 59, retryAfterSeconds: 0 });
    mockListAuditLogs.mockResolvedValue({ logs: [], total: 0, page: 1, limit: 25 });
  });

  it("rejects non-admin users with 403", async () => {
    mockRequireAdminUser.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: { code: "FORBIDDEN" } }, { status: 403 }),
    });

    const res = await GET(new NextRequest("https://talaan.test/api/admin/audit-logs"));
    expect(res.status).toBe(403);
    expect(mockListAuditLogs).not.toHaveBeenCalled();
  });

  it("enforces admin_read rate limit with 429", async () => {
    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfterSeconds: 42 });
    const res = await GET(new NextRequest("https://talaan.test/api/admin/audit-logs"));
    expect(res.status).toBe(429);
  });

  it("rejects invalid limit or status query params with 400", async () => {
    const res = await GET(
      new NextRequest("https://talaan.test/api/admin/audit-logs?limit=500&status=bogus")
    );
    expect(res.status).toBe(400);
    expect(mockListAuditLogs).not.toHaveBeenCalled();
  });

  it("returns paginated audit logs with Cache-Control: no-store and logs view", async () => {
    const res = await GET(
      new NextRequest("https://talaan.test/api/admin/audit-logs?page=1&limit=25&status=denied")
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockListAuditLogs).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ page: 1, limit: 25, status: "denied" })
    );
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "admin_audit_viewed",
        actorId: "admin-1",
        status: "success",
      })
    );
  });
});
