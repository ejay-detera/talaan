import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const mockRequireAdminUser = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockListSystemBackups = vi.fn();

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

vi.mock("@/services/admin/backups", () => ({
  listSystemBackups: (...args: unknown[]) => mockListSystemBackups(...args),
}));

import { GET } from "../route";

describe("GET /api/admin/backups (T-023)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdminUser.mockResolvedValue({
      ok: true,
      user: { id: "admin-1", email: "edetera41@gmail.com" },
    });
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 59, retryAfterSeconds: 0 });
  });

  it("blocks non-admin access with 403", async () => {
    mockRequireAdminUser.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: { code: "FORBIDDEN" } }, { status: 403 }),
    });
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it("returns lastBackedUpAt and archive list with Cache-Control: no-store", async () => {
    mockListSystemBackups.mockResolvedValueOnce({
      lastBackedUpAt: "2026-12-07T18:00:00.000Z",
      latest: {
        filename: "backup-full-2026-12-07T18-00-00Z_aaaaaaaa.talaan.enc",
        backupType: "full",
        createdAtIso: "2026-12-07T18:00:00.000Z",
        bytes: 4096,
      },
      backups: [],
    });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = await res.json();
    expect(json.lastBackedUpAt).toBe("2026-12-07T18:00:00.000Z");
  });
});
