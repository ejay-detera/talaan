import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mockRequireAdminUser = vi.fn();
const mockVerifyAdminPassword = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockDownloadSystemBackup = vi.fn();
const mockRecordAuditEvent = vi.fn();

vi.mock("@/lib/security/admin-auth", () => ({
  requireAdminUser: (...args: unknown[]) => mockRequireAdminUser(...args),
  verifyAdminPassword: (...args: unknown[]) => mockVerifyAdminPassword(...args),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  RATE_LIMITS: { admin_backup_download: { limit: 5, windowSeconds: 600 } },
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  rateLimitExceededResponse: (retry: number) =>
    NextResponse.json({ error: { code: "RATE_LIMITED" } }, { status: 429, headers: { "Retry-After": String(retry) } }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => ({})),
}));

vi.mock("@/services/admin/backups", () => ({
  downloadSystemBackup: (...args: unknown[]) => mockDownloadSystemBackup(...args),
}));

vi.mock("@/lib/security/audit", () => ({
  recordAuditEvent: (...args: unknown[]) => mockRecordAuditEvent(...args),
}));

import { POST } from "../route";

const VALID_FILENAME = "backup-full-2026-12-07T18-00-00Z_aaaaaaaa.talaan.enc";

function makeReq(filename: string, body: unknown) {
  return {
    req: new NextRequest(`https://talaan.test/api/admin/backups/${filename}/download`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    ctx: { params: Promise.resolve({ filename }) },
  };
}

describe("POST /api/admin/backups/[filename]/download (T-023)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdminUser.mockResolvedValue({
      ok: true,
      user: { id: "admin-1", email: "edetera41@gmail.com" },
    });
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 4, retryAfterSeconds: 0 });
    mockVerifyAdminPassword.mockResolvedValue(true);
    mockDownloadSystemBackup.mockResolvedValue(Buffer.from("TLBKencryptedbytes"));
  });

  it("rejects non-admin users with 403", async () => {
    mockRequireAdminUser.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: { code: "FORBIDDEN" } }, { status: 403 }),
    });
    const { req, ctx } = makeReq(VALID_FILENAME, { password: "secret" });
    const res = await POST(req, ctx);
    expect(res.status).toBe(403);
  });

  it("enforces admin_backup_download rate limit with 429", async () => {
    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfterSeconds: 120 });
    const { req, ctx } = makeReq(VALID_FILENAME, { password: "secret" });
    const res = await POST(req, ctx);
    expect(res.status).toBe(429);
  });

  it("rejects invalid/traversal filenames with 400", async () => {
    const { req, ctx } = makeReq("..%2F.env", { password: "secret" });
    const res = await POST(req, ctx);
    expect(res.status).toBe(400);
    expect(mockVerifyAdminPassword).not.toHaveBeenCalled();
  });

  it("rejects missing password with 400", async () => {
    const { req, ctx } = makeReq(VALID_FILENAME, { password: "" });
    const res = await POST(req, ctx);
    expect(res.status).toBe(400);
  });

  it("rejects wrong password with 401 and audits denial without storing password", async () => {
    mockVerifyAdminPassword.mockResolvedValueOnce(false);
    const { req, ctx } = makeReq(VALID_FILENAME, { password: "WrongPassword123!" });
    const res = await POST(req, ctx);

    expect(res.status).toBe(401);
    expect(mockDownloadSystemBackup).not.toHaveBeenCalled();
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "admin_backup_download_denied",
        status: "denied",
        targetId: VALID_FILENAME,
      })
    );
    const loggedMeta = JSON.stringify(mockRecordAuditEvent.mock.calls[0]?.[0] ?? {});
    expect(loggedMeta).not.toContain("WrongPassword123!");
  });

  it("streams raw .talaan.enc bytes and logs download on valid password", async () => {
    const { req, ctx } = makeReq(VALID_FILENAME, { password: "ValidAdminPassword!" });
    const res = await POST(req, ctx);

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/octet-stream");
    expect(res.headers.get("Content-Disposition")).toBe(
      `attachment; filename="${VALID_FILENAME}"`
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.toString("utf8")).toBe("TLBKencryptedbytes");
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "admin_backup_downloaded",
        status: "success",
        targetId: VALID_FILENAME,
      })
    );
  });
});
