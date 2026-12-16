import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "../route";
import { NextRequest } from "next/server";

vi.stubEnv("DATA_ENCRYPTION_KEY", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef");

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

describe("POST /api/pages/[id]/confirm (API-02 / T-005)", () => {
  const pageId = "11111111-2222-3333-4444-555555555555";
  const routeParams = Promise.resolve({ id: pageId });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 if user is not authenticated", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });

    const req = new NextRequest(`http://localhost/api/pages/${pageId}/confirm`, {
      method: "POST",
      body: JSON.stringify({ entries: [] }),
    });

    const res = await POST(req, { params: routeParams });
    expect(res.status).toBe(401);
  });

  it("returns 404 if page does not exist or belongs to another store", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValueOnce({ data: null, error: null }),
        }),
      }),
    });

    const req = new NextRequest(`http://localhost/api/pages/${pageId}/confirm`, {
      method: "POST",
      body: JSON.stringify({
        written_total: 20,
        entries: [
          {
            item: "Item 1",
            amount: 20,
            entry_type: "cash_sale",
          },
        ],
      }),
    });

    const res = await POST(req, { params: routeParams });
    expect(res.status).toBe(404);
  });

  it("returns 409 ALREADY_CONFIRMED if page status is already confirmed", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValueOnce({
            data: { id: pageId, status: "confirmed" },
            error: null,
          }),
        }),
      }),
    });

    const req = new NextRequest(`http://localhost/api/pages/${pageId}/confirm`, {
      method: "POST",
      body: JSON.stringify({
        written_total: 20,
        entries: [
          {
            item: "Item 1",
            amount: 20,
            entry_type: "cash_sale",
          },
        ],
      }),
    });

    const res = await POST(req, { params: routeParams });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error.code).toBe("ALREADY_CONFIRMED");
  });

  it("returns 422 UNRESOLVED_MISMATCH if an entry has a math error that wasn't approved", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValueOnce({
            data: { id: pageId, status: "needs_review" },
            error: null,
          }),
        }),
      }),
    });

    const req = new NextRequest(`http://localhost/api/pages/${pageId}/confirm`, {
      method: "POST",
      body: JSON.stringify({
        written_total: 46,
        entries: [
          {
            item: "Lucky Me",
            quantity: 3,
            unit_price: 12,
            amount: 46, // Mismatch: 3 * 12 = 36 != 46
            entry_type: "credit",
            customer_id: "c1111111-2222-3333-4444-555555555555",
            accept_written: false,
          },
        ],
      }),
    });

    const res = await POST(req, { params: routeParams });
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error.code).toBe("UNRESOLVED_MISMATCH");
  });

  it("returns 200 and calls RPC on valid confirmation", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValueOnce({
            data: { id: pageId, status: "needs_review", store_id: "store-1" },
            error: null,
          }),
        }),
      }),
    });

    mockRpc.mockResolvedValueOnce({
      data: {
        success: true,
        page_id: pageId,
        status: "confirmed",
        computed_total: 36,
        balances: [{ customer_id: "c-1", net_balance: 36 }],
      },
      error: null,
    });

    const req = new NextRequest(`http://localhost/api/pages/${pageId}/confirm`, {
      method: "POST",
      body: JSON.stringify({
        written_total: 36,
        entries: [
          {
            item: "Lucky Me",
            quantity: 3,
            unit_price: 12,
            amount: 36,
            entry_type: "credit",
            customer_id: "c1111111-2222-3333-4444-555555555555",
          },
        ],
      }),
    });

    const res = await POST(req, { params: routeParams });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("confirmed");
    expect(mockRpc).toHaveBeenCalledWith(
      "confirm_page",
      expect.objectContaining({
        p_page_id: pageId,
      })
    );
  });

  it("encrypts and persists customer_phone and customer_email after confirm without overwriting existing contacts with blanks", async () => {
    const cust1 = "c1111111-2222-3333-4444-555555555555";
    const cust2 = "c2222222-2222-3333-4444-555555555555";
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const pageChain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValueOnce({
            data: { id: pageId, status: "needs_review", store_id: "store-1" },
            error: null,
          }),
        }),
      }),
    };

    const existingCustomersChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValueOnce({
        data: [
          {
            id: cust1,
            name: "Aling Nena",
            normalized_name: "aling nena",
            phone_optional: null,
            email_optional: null,
          },
          {
            id: cust2,
            name: "Mang Tomas",
            normalized_name: "mang tomas",
            phone_optional: "v1:existing",
            email_optional: "v1:existing-email",
          },
        ],
        error: null,
      }),
    };

    const updateEq2 = vi.fn().mockResolvedValue({ error: null });
    const updateEq1 = vi.fn().mockReturnValue({ eq: updateEq2 });
    const updateMock = vi.fn().mockReturnValue({ eq: updateEq1 });

    mockFrom
      .mockReturnValueOnce(pageChain)
      .mockReturnValueOnce(existingCustomersChain)
      .mockReturnValueOnce({ update: updateMock });

    mockRpc.mockResolvedValueOnce({
      data: {
        success: true,
        page_id: pageId,
        status: "confirmed",
        computed_total: 80,
        balances: [
          { customer_id: cust1, net_balance: 50 },
          { customer_id: cust2, net_balance: 30 },
        ],
      },
      error: null,
    });

    const req = new NextRequest(`http://localhost/api/pages/${pageId}/confirm`, {
      method: "POST",
      body: JSON.stringify({
        written_total: 80,
        entries: [
          {
            item: "Kape",
            amount: 50,
            entry_type: "credit",
            customer_id: cust1,
            customer_phone: "09171234567",
            customer_email: "nena@example.com",
          },
          {
            item: "Asukal",
            amount: 30,
            entry_type: "credit",
            customer_id: cust2,
            customer_phone: null,
            customer_email: null,
          },
        ],
      }),
    });

    const res = await POST(req, { params: routeParams });
    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalledTimes(1);
    const updateArg = updateMock.mock.calls[0]?.[0] as Record<string, string>;
    expect(updateArg.phone_optional).toMatch(/^enc:v1:/);
    expect(updateArg.email_optional).toMatch(/^enc:v1:/);
  });

  it("returns 422 with exact spreadsheet row number when a row has an invalid 10-digit phone number", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValueOnce({
            data: { id: pageId, status: "needs_review", store_id: "store-1" },
            error: null,
          }),
        }),
      }),
    });

    const req = new NextRequest(`http://localhost/api/pages/${pageId}/confirm`, {
      method: "POST",
      body: JSON.stringify({
        written_total: 100,
        entries: [
          { item: "Lucky Me", amount: 36, entry_type: "credit", new_customer_name: "Aling Nena", customer_phone: "09215252476" },
          { item: "Coke", amount: 40, entry_type: "credit", new_customer_name: "Kuya Jun", customer_phone: "09062263620" },
          { item: "Bayad", amount: 50, entry_type: "payment", new_customer_name: "Mang Jose", customer_phone: "0912345678" },
        ],
      }),
    });

    const res = await POST(req, { params: routeParams });
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error.code).toBe("VALIDATION_ERROR");
    expect(json.error.message).toContain("Row 4");
    expect(json.error.message).toContain("Invalid Philippine mobile number");
  });

  it("deducts store_items stock_qty after confirm and returns low and negative stock_alerts", async () => {
    const cust1 = "c1111111-2222-3333-4444-555555555555";
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const pageChain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValueOnce({
            data: { id: pageId, status: "needs_review", store_id: "store-1" },
            error: null,
          }),
        }),
      }),
    };

    const storeItemsLookupChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValueOnce({
        data: [
          { name: "Sardinas", normalized_name: "sardinas", stock_qty: 8 },
          { name: "Lucky Me", normalized_name: "lucky me", stock_qty: 3 },
        ],
        error: null,
      }),
    };

    const updateEq2 = vi.fn().mockResolvedValue({ error: null });
    const updateEq1 = vi.fn().mockReturnValue({ eq: updateEq2 });
    const storeItemUpdate = vi.fn().mockReturnValue({ eq: updateEq1 });

    mockFrom
      .mockReturnValueOnce(pageChain)
      .mockReturnValueOnce(storeItemsLookupChain)
      .mockReturnValueOnce({ update: storeItemUpdate })
      .mockReturnValueOnce({ update: storeItemUpdate });

    mockRpc.mockResolvedValueOnce({
      data: {
        success: true,
        page_id: pageId,
        status: "confirmed",
        computed_total: 160,
        balances: [{ customer_id: cust1, net_balance: 100 }],
      },
      error: null,
    });

    const req = new NextRequest(`http://localhost/api/pages/${pageId}/confirm`, {
      method: "POST",
      body: JSON.stringify({
        written_total: 160,
        entries: [
          {
            item: "Sardinas",
            quantity: 4,
            unit_price: 25,
            amount: 100,
            entry_type: "credit",
            customer_id: cust1,
          },
          {
            item: "Lucky Me",
            quantity: 5,
            unit_price: 12,
            amount: 60,
            entry_type: "cash_sale",
          },
        ],
      }),
    });

    const res = await POST(req, { params: routeParams });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(storeItemUpdate).toHaveBeenCalledWith({ stock_qty: 4 });
    expect(storeItemUpdate).toHaveBeenCalledWith({ stock_qty: -2 });
    expect(json.stock_alerts).toEqual({
      low: [{ normalized_name: "sardinas", name: "Sardinas", stock_qty: 4 }],
      negative: [{ normalized_name: "lucky me", name: "Lucky Me", stock_qty: -2 }],
    });
  });
});
