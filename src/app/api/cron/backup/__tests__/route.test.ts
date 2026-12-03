import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../route";

const mockCreateSystemBackup = vi.fn();
const mockPruneExpiredBackups = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => ({ mocked: true })),
}));

vi.mock("@/lib/backup/service", () => ({
  createSystemBackup: (...args: unknown[]) => mockCreateSystemBackup(...args),
  pruneExpiredBackups: (...args: unknown[]) => mockPruneExpiredBackups(...args),
}));

describe("GET /api/cron/backup (SAM Phase 2 — T-019)", () => {
  const origCron = process.env.CRON_SECRET;
  const origSvc = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const origKey = process.env.BACKUP_ENCRYPTION_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "cron-secret-value";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
    process.env.BACKUP_ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  });

  afterEach(() => {
    if (origCron !== undefined) process.env.CRON_SECRET = origCron;
    else delete process.env.CRON_SECRET;
    if (origSvc !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = origSvc;
    else delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (origKey !== undefined) process.env.BACKUP_ENCRYPTION_KEY = origKey;
    else delete process.env.BACKUP_ENCRYPTION_KEY;
  });

  it("returns 401 when Authorization header is missing or invalid", async () => {
    const res = await GET(new NextRequest("http://localhost/api/cron/backup"));
    expect(res.status).toBe(401);

    const resWrong = await GET(
      new NextRequest("http://localhost/api/cron/backup", {
        headers: { Authorization: "Bearer wrong" },
      })
    );
    expect(resWrong.status).toBe(401);
  });

  it("returns sanitized 500 without secret names when server backup config is incomplete", async () => {
    delete process.env.BACKUP_ENCRYPTION_KEY;

    const res = await GET(
      new NextRequest("http://localhost/api/cron/backup", {
        headers: { Authorization: "Bearer cron-secret-value" },
      })
    );
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error.code).toBe("SERVER_MISCONFIGURED");
    expect(JSON.stringify(json)).not.toContain("BACKUP_ENCRYPTION_KEY");
  });

  it("creates, verifies, and prunes daily differential backup via service_role", async () => {
    mockCreateSystemBackup.mockResolvedValueOnce({
      filename: "backup-diff-2026-12-03T18-00-00Z_11111111.talaan.enc",
      backupType: "differential",
      bytes: 2048,
      verified: true,
      manifest: {
        backup_id: "11111111-1111-4111-8111-111111111111",
        backup_type: "differential",
        table_counts: { stores: 1, customers: 2, pages: 1, entries: 3, reminders: 0, audit_logs: 4 },
        storage_object_count: 1,
      },
    });
    mockPruneExpiredBackups.mockResolvedValueOnce({ pruned: ["old.talaan.enc"] });

    const res = await GET(
      new NextRequest("http://localhost/api/cron/backup", {
        headers: { Authorization: "Bearer cron-secret-value" },
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.backup_type).toBe("differential");
    expect(json.verified).toBe(true);
    expect(json.pruned_count).toBe(1);
    expect(mockCreateSystemBackup).toHaveBeenCalledWith(
      expect.objectContaining({
        includeStorage: true,
        uploadToBucket: true,
      })
    );
  });
});
