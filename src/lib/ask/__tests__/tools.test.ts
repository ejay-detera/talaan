import { describe, it, expect, vi } from "vitest";
import { executeAskTool, type ToolExecutionContext } from "../tools";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

describe("executeAskTool", () => {
  function createMockSupabase(): SupabaseClient<Database> {
    const mockCustomers = [
      {
        id: "c-1",
        store_id: "s-1",
        name: "Nanay Cora",
        phone_optional: "09171234567",
        email_optional: "cora@example.com",
        created_at: "2026-10-20T00:00:00Z",
      },
      {
        id: "c-2",
        store_id: "s-1",
        name: "Kuya Jun",
        phone_optional: null,
        email_optional: null,
        created_at: "2026-10-20T00:00:00Z",
      },
      {
        id: "c-3",
        store_id: "s-1",
        name: "Ate Tess",
        phone_optional: "09189998888",
        email_optional: "tess@example.com",
        created_at: "2026-10-20T00:00:00Z",
      },
    ];

    const mockEntries = [
      {
        id: "e-1",
        customer_id: "c-1",
        extracted_customer_name: "Nanay Cora",
        item: "Lucky Me",
        amount: 45.0,
        entry_type: "credit",
        confirmed_by_user: true,
        created_at: "2026-10-21T00:00:00Z", // Inactive >= 7 days
      },
      {
        id: "e-2",
        customer_id: "c-2",
        extracted_customer_name: "Kuya Jun",
        item: "Coke Mismo",
        amount: 600.0,
        entry_type: "credit",
        confirmed_by_user: true,
        created_at: "2026-11-01T00:00:00Z", // Over 500 limit
      },
      {
        id: "e-3",
        customer_id: "c-3",
        extracted_customer_name: "Ate Tess",
        item: "Sardinas",
        amount: 50.0,
        entry_type: "credit",
        confirmed_by_user: true,
        created_at: "2026-11-01T00:00:00Z",
      },
      {
        id: "e-4",
        customer_id: "c-3",
        extracted_customer_name: "Ate Tess",
        item: "Bayad",
        amount: 50.0,
        entry_type: "payment",
        confirmed_by_user: true,
        created_at: "2026-11-02T00:00:00Z",
      },
    ];

    const mockStoreItems = [
      {
        store_id: "s-1",
        name: "Sardinas",
        normalized_name: "sardinas",
        unit_price: 25,
        cost_price: 21,
        stock_qty: 3,
      },
      {
        store_id: "s-1",
        name: "Lucky Me",
        normalized_name: "lucky me",
        unit_price: 12,
        cost_price: 9.5,
        stock_qty: 24,
      },
    ];

    const mockPages = [
      {
        id: "p-1",
        page_date: "2026-10-27",
        written_total: 71.0,
        computed_total: 121.0,
        has_page_discrepancy: true,
        status: "confirmed",
        retake_reason: null,
        model: "meta/muse-glimmer-30b",
        created_at: "2026-10-27T10:00:00Z",
      },
      {
        id: "p-2",
        page_date: "2026-10-28",
        written_total: 50.0,
        computed_total: 50.0,
        has_page_discrepancy: false,
        status: "confirmed",
        retake_reason: null,
        model: "meta/muse-glimmer-30b",
        created_at: "2026-10-28T10:00:00Z",
      },
    ];

    function createQueryBuilder(data: unknown) {
      const builder: Record<string, unknown> = {
        data,
        error: null,
      };
      builder.select = vi.fn().mockReturnValue(builder);
      builder.eq = vi.fn().mockReturnValue(builder);
      builder.order = vi.fn().mockReturnValue(builder);
      builder.range = vi.fn().mockReturnValue(builder);
      builder.limit = vi.fn().mockReturnValue(builder);
      builder.then = (resolve: (val: unknown) => unknown, reject?: (err: unknown) => unknown) =>
        Promise.resolve({ data, error: null }).then(resolve, reject);
      return builder;
    }

    const client = {
      from: vi.fn((table: string) => {
        if (table === "customers") return createQueryBuilder(mockCustomers);
        if (table === "entries") return createQueryBuilder(mockEntries);
        if (table === "pages") return createQueryBuilder(mockPages);
        if (table === "store_items") return createQueryBuilder(mockStoreItems);
        return createQueryBuilder([]);
      }),
    } as unknown as SupabaseClient<Database>;

    return client;
  }

  it("executes list_overdue_customers and populates cards + allowed centavos", async () => {
    const supabase = createMockSupabase();
    const ctx: ToolExecutionContext = { supabase };

    const out = await executeAskTool("list_overdue_customers", { min_days: 7 }, ctx);
    expect(out.toolName).toBe("list_overdue_customers");
    expect(out.cards?.overdue_customers?.length).toBe(2);
    // The older unpaid purchase ranks first even though it has the lower balance.
    expect(out.cards?.overdue_customers?.[0].name).toBe("Nanay Cora");
    expect(out.allowedAmountsCentavos).toContain(60000);
    expect(out.allowedAmountsCentavos).toContain(4500);
    expect(out.allowedAmountsCentavos).toContain(64500); // Total overdue
  });

  it("executes get_customer_balance with exact customer matching", async () => {
    const supabase = createMockSupabase();
    const ctx: ToolExecutionContext = { supabase };

    const out = await executeAskTool("get_customer_balance", { name: "Cora" }, ctx);
    expect(out.toolName).toBe("get_customer_balance");
    expect(out.cards?.customer_balance?.name).toBe("Nanay Cora");
    expect(out.cards?.customer_balance?.balance).toBe("₱45.00");
    expect(out.allowedAmountsCentavos).toContain(4500);
  });

  it("executes check_page_discrepancies and filters matching pages", async () => {
    const supabase = createMockSupabase();
    const ctx: ToolExecutionContext = { supabase };

    const out = await executeAskTool("check_page_discrepancies", { limit: 5 }, ctx);
    expect(out.toolName).toBe("check_page_discrepancies");
    expect(out.cards?.discrepancy_pages?.length).toBe(1);
    expect(out.cards?.discrepancy_pages?.[0].written_total).toBe("₱71.00");
    expect(out.cards?.discrepancy_pages?.[0].computed_total).toBe("₱121.00");
    expect(out.cards?.discrepancy_pages?.[0].diff).toBe("₱50.00");
    expect(out.allowedAmountsCentavos).toContain(7100);
    expect(out.allowedAmountsCentavos).toContain(12100);
    expect(out.allowedAmountsCentavos).toContain(5000);
  });

  it("executes get_store_summary and calculates liquidity plus non-PII store metrics", async () => {
    const supabase = createMockSupabase();
    const ctx: ToolExecutionContext = { supabase };

    const out = await executeAskTool("get_store_summary", { period: "week" }, ctx);
    expect(out.toolName).toBe("get_store_summary");
    expect(out.cards?.store_summary?.debtor_count).toBe(2);
    expect(out.result.settled_customers_count).toBe(1);
    expect(out.result.inventory_item_count).toBe(2);
    expect(out.result.low_stock_count).toBe(1);
    expect(out.allowedAmountsCentavos.length).toBeGreaterThan(0);
  });

  it("executes list_customers_by_payment_status for paid and unpaid customers without leaking phone/email PII", async () => {
    const supabase = createMockSupabase();
    const ctx: ToolExecutionContext = { supabase };

    const paidOut = await executeAskTool("list_customers_by_payment_status", { status: "paid" }, ctx);
    expect(paidOut.toolName).toBe("list_customers_by_payment_status");
    expect(paidOut.cards?.payment_status_customers?.customers.map((c) => c.name)).toEqual(["Ate Tess"]);
    expect(JSON.stringify(paidOut)).not.toContain("09189998888");
    expect(JSON.stringify(paidOut)).not.toContain("tess@example.com");
    expect(JSON.stringify(paidOut)).not.toContain("phone");
    expect(JSON.stringify(paidOut)).not.toContain("email");

    const unpaidOut = await executeAskTool("list_customers_by_payment_status", { status: "unpaid" }, ctx);
    expect(unpaidOut.cards?.payment_status_customers?.customers.map((c) => c.name)).toEqual([
      "Kuya Jun",
      "Nanay Cora",
    ]);
    expect(unpaidOut.allowedAmountsCentavos).toContain(64500);
    expect(JSON.stringify(unpaidOut)).not.toContain("09171234567");
    expect(JSON.stringify(unpaidOut)).not.toContain("cora@example.com");
  });

  it("executes list_recent_transactions and list_inventory_and_sales without PII", async () => {
    const supabase = createMockSupabase();
    const ctx: ToolExecutionContext = { supabase };

    const txOut = await executeAskTool("list_recent_transactions", { limit: 10 }, ctx);
    expect(txOut.toolName).toBe("list_recent_transactions");
    expect(txOut.cards?.recent_transactions?.length).toBeGreaterThan(0);
    expect(txOut.allowedAmountsCentavos).toContain(60000);
    expect(JSON.stringify(txOut)).not.toContain("cora@example.com");
    expect(JSON.stringify(txOut)).not.toContain("09171234567");

    const invOut = await executeAskTool("list_inventory_and_sales", { limit: 10 }, ctx);
    expect(invOut.toolName).toBe("list_inventory_and_sales");
    expect(invOut.cards?.inventory_snapshot?.low_stock_count).toBe(1);
    expect(invOut.cards?.inventory_snapshot?.items.length).toBe(2);
    expect(invOut.allowedAmountsCentavos).toContain(2500);
  });
});
