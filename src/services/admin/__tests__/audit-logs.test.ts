import { describe, expect, it, vi } from "vitest";
import { listAuditLogs } from "../audit-logs";

function makeAuditAdminMock(rows: unknown[] = [], count = 0) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue({ data: rows, count, error: null }),
  };

  return {
    admin: {
      from: vi.fn(() => query),
    },
    query,
  };
}

describe("admin audit-logs service (T-022)", () => {
  it("queries audit_logs sorted newest first with pagination and filters", async () => {
    const sampleRows = [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        occurred_at: "2026-12-08T00:00:00Z",
        actor_id: "11111111-1111-4111-8111-111111111111",
        store_id: "22222222-2222-4222-8222-222222222222",
        action: "page_confirmed",
        target_type: "page",
        target_id: "33333333-3333-4333-8333-333333333333",
        status: "success",
        metadata: { entries_count: 5 },
      },
    ];
    const { admin, query } = makeAuditAdminMock(sampleRows, 1);

    const res = await listAuditLogs(admin as never, {
      page: 2,
      limit: 25,
      action: "page_confirmed",
      status: "success",
      storeId: "22222222-2222-4222-8222-222222222222",
      from: "2026-12-01",
      to: "2026-12-08",
    });

    expect(admin.from).toHaveBeenCalledWith("audit_logs");
    expect(query.eq).toHaveBeenCalledWith("action", "page_confirmed");
    expect(query.eq).toHaveBeenCalledWith("status", "success");
    expect(query.eq).toHaveBeenCalledWith(
      "store_id",
      "22222222-2222-4222-8222-222222222222"
    );
    expect(query.gte).toHaveBeenCalledWith("occurred_at", "2026-12-01T00:00:00.000Z");
    expect(query.lte).toHaveBeenCalledWith("occurred_at", "2026-12-08T23:59:59.999Z");
    expect(query.order).toHaveBeenCalledWith("occurred_at", { ascending: false });
    expect(query.range).toHaveBeenCalledWith(25, 49);
    expect(res).toEqual({
      logs: sampleRows,
      total: 1,
      page: 2,
      limit: 25,
    });
  });
});
