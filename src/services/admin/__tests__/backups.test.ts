import { describe, expect, it, vi } from "vitest";
import { downloadSystemBackup, listSystemBackups } from "../backups";

describe("admin backups service (T-023)", () => {
  it("parses, sorts newest first, and computes lastBackedUpAt", async () => {
    const mockAdmin = {
      storage: {
        from: vi.fn(() => ({
          list: vi.fn().mockResolvedValue({
            data: [
              {
                name: "backup-full-2026-12-01T18-00-00Z_aaaaaaaa.talaan.enc",
                metadata: { size: 2048 },
                updated_at: "2026-12-01T18:00:05Z",
              },
              {
                name: "ignore-unrelated.txt",
                metadata: { size: 12 },
              },
              {
                name: "backup-diff-2026-12-07T18-00-00Z_bbbbbbbb.talaan.enc",
                metadata: { size: 512 },
                updated_at: "2026-12-07T18:00:04Z",
              },
            ],
            error: null,
          }),
        })),
      },
    };

    const res = await listSystemBackups(mockAdmin as never);
    expect(res.lastBackedUpAt).toBe("2026-12-07T18:00:00.000Z");
    expect(res.latest?.filename).toBe(
      "backup-diff-2026-12-07T18-00-00Z_bbbbbbbb.talaan.enc"
    );
    expect(res.backups.map((b) => b.backupType)).toEqual(["differential", "full"]);
  });

  it("handles empty bucket cleanly", async () => {
    const mockAdmin = {
      storage: {
        from: vi.fn(() => ({
          list: vi.fn().mockResolvedValue({ data: [], error: null }),
        })),
      },
    };

    const res = await listSystemBackups(mockAdmin as never);
    expect(res).toEqual({
      lastBackedUpAt: null,
      latest: null,
      backups: [],
    });
  });

  it("rejects invalid filenames before touching storage download", async () => {
    const downloadMock = vi.fn();
    const mockAdmin = {
      storage: {
        from: vi.fn(() => ({ download: downloadMock })),
      },
    };

    await expect(
      downloadSystemBackup(mockAdmin as never, "../secret.env")
    ).rejects.toThrow(/Invalid backup filename/i);
    expect(downloadMock).not.toHaveBeenCalled();
  });
});
