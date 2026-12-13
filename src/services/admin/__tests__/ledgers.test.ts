import { describe, expect, it, vi } from "vitest";
import { getReadOnlyStoreLedger, listAllUserStores } from "../ledgers";

function makeStoreAdminMock() {
  const stores = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      owner_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      name: "Aling Rosa's Sari-Sari Store",
      created_at: "2026-12-01T00:00:00Z",
    },
  ];
  const customers = [
    {
      id: "22222222-2222-4222-8222-222222222222",
      store_id: stores[0].id,
      name: "Mang Jose",
      normalized_name: "mang jose",
      phone_optional: "enc:v1:secretphone",
      email_optional: "enc:v1:secretemail",
      credit_limit: 500,
      created_at: "2026-12-01T01:00:00Z",
    },
  ];
  const pages = [
    {
      id: "33333333-3333-4333-8333-333333333333",
      store_id: stores[0].id,
      page_date: "2026-12-05",
      written_total: 120.5,
      computed_total: 120.5,
      has_page_discrepancy: false,
      status: "confirmed",
      model: "gemini-3.1-flash-lite",
      created_at: "2026-12-05T02:00:00Z",
      confirmed_at: "2026-12-05T02:05:00Z",
    },
  ];
  const entries = [
    {
      id: "44444444-4444-4444-8444-444444444444",
      page_id: pages[0].id,
      store_id: stores[0].id,
      customer_id: customers[0].id,
      extracted_customer_name: "Mang Jose",
      item: "Lucky Me Pancit Canton",
      quantity: 3,
      unit_price: 15,
      amount: 45.0,
      unapplied_amount: 0,
      entry_type: "credit",
      line_discrepancy: false,
      needs_review: false,
      confirmed_by_user: true,
      created_at: "2026-12-05T02:01:00Z",
    },
    {
      id: "55555555-5555-4555-8555-555555555555",
      page_id: null,
      store_id: stores[0].id,
      customer_id: customers[0].id,
      extracted_customer_name: null,
      item: "Partial Bayad",
      quantity: null,
      unit_price: null,
      amount: 20.0,
      unapplied_amount: 0,
      entry_type: "payment",
      line_discrepancy: false,
      needs_review: false,
      confirmed_by_user: true,
      created_at: "2026-12-06T02:00:00Z",
    },
    {
      id: "66666666-6666-4666-8666-666666666666",
      page_id: pages[0].id,
      store_id: stores[0].id,
      customer_id: null,
      extracted_customer_name: null,
      item: "Unconfirmed Draft Row",
      quantity: 1,
      unit_price: 99,
      amount: 99.0,
      unapplied_amount: 0,
      entry_type: "credit",
      line_discrepancy: false,
      needs_review: true,
      confirmed_by_user: false,
      created_at: "2026-12-07T02:00:00Z",
    },
  ];

  const makeTable = (rows: unknown[]) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue({ data: rows, error: null }),
    maybeSingle: vi.fn().mockResolvedValue({ data: rows[0] ?? null, error: null }),
  });

  const admin = {
    auth: {
      admin: {
        listUsers: vi.fn().mockResolvedValue({
          data: {
            users: [{ id: stores[0].owner_id, email: "rosa@talaan.test" }],
          },
          error: null,
        }),
      },
    },
    from: vi.fn((table: string) => {
      if (table === "stores") return makeTable(stores);
      if (table === "customers") return makeTable(customers);
      if (table === "pages") return makeTable(pages);
      if (table === "entries") return makeTable(entries);
      return makeTable([]);
    }),
  };

  return { admin, storeId: stores[0].id };
}

describe("admin ledgers service (T-024)", () => {
  it("computes centavo-exact net_utang per store excluding unconfirmed entries", async () => {
    const { admin } = makeStoreAdminMock();
    const list = await listAllUserStores(admin as never);

    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      name: "Aling Rosa's Sari-Sari Store",
      owner_email: "rosa@talaan.test",
      customer_count: 1,
      page_count: 1,
      confirmed_entry_count: 2,
      net_utang: 25,
    });
  });

  it("returns read-only store ledger with zero raw PII or ciphertext", async () => {
    const { admin, storeId } = makeStoreAdminMock();
    const detail = await getReadOnlyStoreLedger(admin as never, storeId);

    expect(detail).not.toBeNull();
    expect(detail?.totals.net_utang).toBe(25);
    expect(detail?.customers[0]).toMatchObject({
      name: "Mang Jose",
      net_balance: 25,
      has_phone: true,
      has_email: true,
    });
    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain("secretphone");
    expect(serialized).not.toContain("secretemail");
    expect(serialized).not.toContain("enc:v1:");
    expect(serialized).not.toContain("phone_optional");
    expect(serialized).not.toContain("email_optional");
  });
});
