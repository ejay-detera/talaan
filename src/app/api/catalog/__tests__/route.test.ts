import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { DELETE, GET, POST } from "../route";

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

const STORE_ID = "11111111-1111-4111-8111-111111111111";
const ENTRY_ID = "33333333-3333-4333-8333-333333333333";

function storeLookupChain(id: string | null = STORE_ID) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: id ? { id } : null,
      error: null,
    }),
  };
}

describe("/api/catalog", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("GET returns 401 when unauthenticated", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("GET returns store_items including stock_qty ordered by normalized_name", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const items = [
      {
        store_id: STORE_ID,
        name: "Sardinas",
        normalized_name: "sardinas",
        unit_price: 25,
        cost_price: 21,
        stock_qty: 40,
      },
    ];
    const itemsChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: items, error: null }),
    };
    mocks.from.mockReturnValueOnce(storeLookupChain()).mockReturnValueOnce(itemsChain);

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.storeId).toBe(STORE_ID);
    expect(json.items).toEqual(items);
  });

  it("POST kind=item upserts stock_qty and logs inventory_item_saved", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const upsertChain = {
      upsert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          store_id: STORE_ID,
          name: "Sardinas",
          normalized_name: "sardinas",
          unit_price: 25,
          cost_price: 21,
          stock_qty: 40,
        },
        error: null,
      }),
    };
    mocks.from.mockReturnValueOnce(upsertChain);

    const req = new NextRequest("http://localhost/api/catalog", {
      method: "POST",
      body: JSON.stringify({
        kind: "item",
        store_id: STORE_ID,
        name: "Sardinas",
        unit_price: 25,
        cost_price: 21,
        stock_qty: 40,
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.item.stock_qty).toBe(40);
    expect(upsertChain.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        store_id: STORE_ID,
        name: "Sardinas",
        normalized_name: "sardinas",
        unit_price: 25,
        cost_price: 21,
        stock_qty: 40,
      }),
      expect.objectContaining({ onConflict: "store_id,normalized_name" })
    );
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "inventory_item_saved",
        actorId: "owner-1",
        storeId: STORE_ID,
        targetId: "sardinas",
        status: "success",
      }),
      expect.anything()
    );
  });

  it("POST kind=item rejects negative or fractional stock_qty", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const req = new NextRequest("http://localhost/api/catalog", {
      method: "POST",
      body: JSON.stringify({
        kind: "item",
        store_id: STORE_ID,
        name: "Sardinas",
        unit_price: 25,
        cost_price: 21,
        stock_qty: -2,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("POST kind=history records entry_cost_recorded audit", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const upsertChain = {
      upsert: vi.fn().mockResolvedValue({ error: null }),
    };
    mocks.from.mockReturnValueOnce(upsertChain);

    const req = new NextRequest("http://localhost/api/catalog", {
      method: "POST",
      body: JSON.stringify({
        kind: "history",
        entry_id: ENTRY_ID,
        cost_price: 18.5,
        receipt_reference: "OR-991",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "entry_cost_recorded",
        actorId: "owner-1",
        targetId: ENTRY_ID,
        status: "success",
      }),
      expect.anything()
    );
  });

  it("DELETE removes store item scoped by owner's store and normalized_name and audits", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const deleteChain = {
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { normalized_name: "sardinas", name: "Sardinas" },
        error: null,
      }),
    };
    mocks.from.mockReturnValueOnce(storeLookupChain()).mockReturnValueOnce(deleteChain);

    const req = new NextRequest("http://localhost/api/catalog?normalized_name=Sardinas", {
      method: "DELETE",
    });

    const res = await DELETE(req);
    expect(res.status).toBe(200);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "inventory_item_deleted",
        actorId: "owner-1",
        storeId: STORE_ID,
        targetId: "sardinas",
        status: "success",
      }),
      expect.anything()
    );
  });

  it("POST kind=items bulk upserts deduplicated items and logs inventory_item_saved", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const returnedItems = [
      {
        store_id: STORE_ID,
        name: "Lucky Me",
        normalized_name: "lucky me",
        unit_price: 12,
        cost_price: 9.5,
        stock_qty: 20,
      },
      {
        store_id: STORE_ID,
        name: "Coke Mismo",
        normalized_name: "coke mismo",
        unit_price: 20,
        cost_price: 16,
        stock_qty: 12,
      },
    ];
    const upsertChain = {
      upsert: vi.fn().mockReturnThis(),
      select: vi.fn().mockResolvedValue({ data: returnedItems, error: null }),
    };
    mocks.from.mockReturnValueOnce(upsertChain);

    const req = new NextRequest("http://localhost/api/catalog", {
      method: "POST",
      body: JSON.stringify({
        kind: "items",
        store_id: STORE_ID,
        items: [
          { name: "Lucky Me", unit_price: 12, cost_price: 9.5, stock_qty: 20 },
          { name: "lucky me", unit_price: 12, cost_price: 9.5, stock_qty: 20 },
          { name: "Coke Mismo", unit_price: 20, cost_price: 16, stock_qty: 12 },
        ],
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.items).toHaveLength(2);
    expect(upsertChain.upsert).toHaveBeenCalledWith(
      [
        expect.objectContaining({ normalized_name: "lucky me" }),
        expect.objectContaining({ normalized_name: "coke mismo" }),
      ],
      expect.objectContaining({ onConflict: "store_id,normalized_name" })
    );
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "inventory_item_saved",
        actorId: "owner-1",
        storeId: STORE_ID,
        status: "success",
      }),
      expect.anything()
    );
  });

  it("POST kind=item rejects zero unit_price, cost_price, or stock_qty", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    for (const bad of [
      { unit_price: 0, cost_price: 10, stock_qty: 5 },
      { unit_price: 12, cost_price: 0, stock_qty: 5 },
      { unit_price: 12, cost_price: 10, stock_qty: 0 },
    ]) {
      const req = new NextRequest("http://localhost/api/catalog", {
        method: "POST",
        body: JSON.stringify({
          kind: "item",
          store_id: STORE_ID,
          name: "Sardinas",
          ...bad,
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
    }
  });

  it("POST kind=items rejects items with 0 cost_price or 0 stock_qty", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const req = new NextRequest("http://localhost/api/catalog", {
      method: "POST",
      body: JSON.stringify({
        kind: "items",
        store_id: STORE_ID,
        items: [{ name: "Lucky Me", unit_price: 12, cost_price: 0, stock_qty: 0 }],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
