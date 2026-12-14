import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const mockRequireAdminUser = vi.fn();
const mockVerifyAdminPassword = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockListSystemBackups = vi.fn();
const mockCreateSystemBackup = vi.fn();
const mockPruneExpiredBackups = vi.fn();

vi.mock("@/lib/security/admin-auth", () => ({
  requireAdminUser: (...args: unknown[]) => mockRequireAdminUser(...args),
  verifyAdminPassword: (...args: unknown[]) => mockVerifyAdminPassword(...args),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  RATE_LIMITS: {
    admin_read: { limit: 60, windowSeconds: 60 },
    admin_backup_download: { limit: 10, windowSeconds: 300 },
  },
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

vi.mock("@/lib/backup/service", () => ({
  createSystemBackup: (...args: unknown[]) => mockCreateSystemBackup(...args),
  pruneExpiredBackups: (...args: unknown[]) => mockPruneExpiredBackups(...args),
}));

import { GET, POST } from "../route";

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

  it("POST rejects invalid admin password with 401", async () => {
    mockVerifyAdminPassword.mockResolvedValueOnce(false);
    const req = new Request("http://localhost/api/admin/backups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "wrong", type: "auto" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("POST creates and uploads an encrypted backup after password verification", async () => {
    mockVerifyAdminPassword.mockResolvedValueOnce(true);
    mockCreateSystemBackup.mockResolvedValueOnce({
      filename: "backup-full-2026-12-14T04-00-00Z_12345678.talaan.enc",
      backupType: "full",
      bytes: 8192,
      verified: true,
      manifest: {
        backup_id: "b-1",
        table_counts: { stores: 7, entries: 142 },
        storage_object_count: 2,
      },
    });
    mockPruneExpiredBackups.mockResolvedValueOnce({ pruned: [] });

    const req = new Request("http://localhost/api/admin/backups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "correct-password", type: "full" }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.filename).toBe("backup-full-2026-12-14T04-00-00Z_12345678.talaan.enc");
    expect(mockCreateSystemBackup).toHaveBeenCalledWith(
      expect.objectContaining({
        requestedType: "full",
        includeStorage: true,
        uploadToBucket: true,
      })
    );
  });
});
