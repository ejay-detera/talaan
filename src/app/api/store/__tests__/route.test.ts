import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "../route";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: mocks.from,
  }),
}));
vi.mock("@/lib/security/audit", () => ({
  recordAuditEvent: mocks.audit,
}));

function makeReq(body: unknown) {
  return new Request("http://localhost/api/store", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/store", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    const res = await PATCH(makeReq({ name: "Aling Rosa" }));
    expect(res.status).toBe(401);
  });

  it("returns 400 when store prefix is empty or bare 'Store'", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const res = await PATCH(makeReq({ name: "  Store " }));
    expect(res.status).toBe(400);
  });

  it("appends 'Store' once, updates under owner_id, and audits", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const storeId = "11111111-1111-4111-8111-111111111111";

    const selectChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: storeId, name: "Aling Nena's Sari-Sari Store" },
        error: null,
      }),
    };
    const updateChain = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: storeId, name: "Aling Rosa's Sari-Sari Store" },
        error: null,
      }),
    };
    mocks.from.mockReturnValueOnce(selectChain).mockReturnValueOnce(updateChain);

    const res = await PATCH(makeReq({ name: "Aling Rosa's Sari-Sari" }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.store.name).toBe("Aling Rosa's Sari-Sari Store");
    expect(updateChain.update).toHaveBeenCalledWith({
      name: "Aling Rosa's Sari-Sari Store",
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "store_name_updated",
        actorId: "owner-1",
        storeId,
        status: "success",
      }),
      expect.anything()
    );
  });
});
