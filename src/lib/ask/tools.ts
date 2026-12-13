import type { ChatCompletionTool } from "openai/resources/chat/completions";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { listCustomersWithBalances } from "@/services/customers";
import { listRecentPages } from "@/services/pages";
import { findOverdueCustomers } from "@/lib/ledger/overdue";
import { findMatchingCustomer, normalizeCustomerName } from "@/lib/ledger/match";
import { computeLiquidityHealth, type LiquidityEntry } from "@/lib/ledger/liquidity";
import { toCentavos, toPesos } from "@/lib/ledger/math";
import type { AskResultCards } from "./schemas";

export const ASK_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "list_overdue_customers",
      description: "List customers whose oldest unpaid purchase meets the age threshold or whose balance exceeds their credit limit.",
      parameters: {
        type: "object",
        properties: {
          min_days: { type: "number", description: "Minimum age in days of the oldest unpaid purchase (default 7)" },
          limit: { type: "number", description: "Max customers to return (default 5)" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_customer_balance",
      description: "Get the current balance and recent transactions for a specific customer by name.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "The name of the customer, e.g. 'Nanay Cora' or 'Jun'" },
        },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_page_discrepancies",
      description: "Check for notebook pages where the computed total does not match the handwritten written total.",
      parameters: {
        type: "object",
        properties: {
          limit: { type: "number", description: "Max pages to inspect (default 5)" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_store_summary",
      description: "Get general store health including liquidity ratio (cash vs credit), paid vs unpaid customer counts, and inventory stock counts.",
      parameters: {
        type: "object",
        properties: {
          period: { type: "string", enum: ["week", "month"], description: "Time period (default 'week')" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_customers_by_payment_status",
      description: "List customers who have already settled/paid their balances ('paid'), customers who still owe unpaid credit ('unpaid'), or all customers ('all'). Never includes phone numbers or email addresses.",
      parameters: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["paid", "unpaid", "all"],
            description: "Filter by payment status: 'paid' (settled, ₱0.00 balance), 'unpaid' (still has balance), or 'all'.",
          },
          limit: { type: "number", description: "Max customers to return (default 10, max 25)" },
        },
        required: ["status"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_recent_transactions",
      description: "List recent confirmed store ledger transactions (credits, payments, cash sales) without any personal phone/email PII.",
      parameters: {
        type: "object",
        properties: {
          limit: { type: "number", description: "Max transactions to return (default 10, max 25)" },
          entry_type: { type: "string", enum: ["credit", "payment", "cash_sale"], description: "Optional filter by entry type" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_inventory_and_sales",
      description: "List catalog products with retail price, wholesale cost, and stock count, highlighting low-stock items (5 or fewer pcs).",
      parameters: {
        type: "object",
        properties: {
          limit: { type: "number", description: "Max inventory items to return (default 12, max 30)" },
        },
        required: [],
      },
    },
  },
];

export interface ToolExecutionContext {
  supabase: SupabaseClient<Database>;
}

export interface ToolExecutionOutput {
  toolName: string;
  result: Record<string, unknown>;
  cards?: AskResultCards;
  allowedAmountsCentavos: number[];
}

export async function executeAskTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ToolExecutionOutput> {
  const allowedAmountsCentavos: number[] = [];

  switch (toolName) {
    case "list_overdue_customers": {
      const minDays = typeof rawArgs.min_days === "number" ? rawArgs.min_days : 7;
      const limit = typeof rawArgs.limit === "number" ? rawArgs.limit : 5;

      const { customers } = await listCustomersWithBalances(ctx.supabase);
      const overdueSummary = findOverdueCustomers(customers, { minDays, limit });

      for (const c of overdueSummary.overdue_customers) {
        allowedAmountsCentavos.push(c.balance_centavos);
      }
      allowedAmountsCentavos.push(overdueSummary.total_overdue_centavos);

      const cards: AskResultCards = {
        overdue_customers: overdueSummary.overdue_customers.map((c) => ({
          id: c.id,
          name: c.name,
          balance: c.balance_formatted,
          balance_num: c.balance,
          days_inactive: c.days_inactive,
          reason: c.reason,
        })),
      };

      return {
        toolName,
        result: {
          overdue_customers: overdueSummary.overdue_customers,
          total_overdue: overdueSummary.total_overdue_formatted,
          total_overdue_centavos: overdueSummary.total_overdue_centavos,
          count: overdueSummary.overdue_count,
        },
        cards,
        allowedAmountsCentavos,
      };
    }

    case "get_customer_balance": {
      const searchName = String(rawArgs.name || "").trim();
      const { customers } = await listCustomersWithBalances(ctx.supabase);

      const matched = findMatchingCustomer(searchName, customers);

      if (!matched) {
        // Check for partial or ambiguous candidates
        const normSearch = normalizeCustomerName(searchName);
        const candidates = customers
          .filter((c) => normalizeCustomerName(c.name).includes(normSearch))
          .map((c) => ({ id: c.id, name: c.name }));

        if (candidates.length > 1) {
          return {
            toolName,
            result: { ambiguous: true, candidates },
            cards: { ambiguous_candidates: candidates },
            allowedAmountsCentavos: [],
          };
        }

        return {
          toolName,
          result: { not_found: true, searched_name: searchName },
          cards: {},
          allowedAmountsCentavos: [],
        };
      }

      const fullCustomer = customers.find((c) => c.id === matched.id);
      const balance = fullCustomer?.balance ?? 0;
      const balanceCentavos = toCentavos(balance);
      allowedAmountsCentavos.push(balanceCentavos);

      // Fetch recent 5 confirmed entries for this customer
      const { data: rawEntries } = await ctx.supabase
        .from("entries")
        .select("id, item, amount, entry_type, created_at")
        .eq("customer_id", matched.id)
        .eq("confirmed_by_user", true)
        .order("created_at", { ascending: false })
        .limit(5);

      const recentEntries = (rawEntries || []).map((e) => {
        const amt = Number(e.amount);
        allowedAmountsCentavos.push(toCentavos(amt));
        return {
          item: e.item,
          amount: `₱${amt.toFixed(2)}`,
          entry_type: e.entry_type,
          date: e.created_at,
        };
      });

      const cards: AskResultCards = {
        customer_balance: {
          id: matched.id,
          name: matched.name,
          balance: `₱${balance.toFixed(2)}`,
          balance_num: balance,
          total_credit: `₱${(fullCustomer?.total_credit ?? 0).toFixed(2)}`,
          total_payment: `₱${(fullCustomer?.total_payment ?? 0).toFixed(2)}`,
          last_activity_at: fullCustomer?.last_activity_at ?? null,
          recent_entries: recentEntries,
        },
      };

      return {
        toolName,
        result: {
          id: matched.id,
          name: matched.name,
          balance: `₱${balance.toFixed(2)}`,
          balance_centavos: balanceCentavos,
          total_credit: `₱${(fullCustomer?.total_credit ?? 0).toFixed(2)}`,
          total_payment: `₱${(fullCustomer?.total_payment ?? 0).toFixed(2)}`,
          last_activity_at: fullCustomer?.last_activity_at,
          recent_entries: recentEntries,
        },
        cards,
        allowedAmountsCentavos,
      };
    }

    case "check_page_discrepancies": {
      const limit = typeof rawArgs.limit === "number" ? rawArgs.limit : 5;
      const recentPages = await listRecentPages(ctx.supabase, limit * 2);

      const discrepancyPages = recentPages.filter(
        (p) => p.has_page_discrepancy || (p.written_total !== null && p.written_total !== p.computed_total)
      );

      const cardItems = discrepancyPages.slice(0, limit).map((p) => {
        const written = Number(p.written_total ?? 0);
        const computed = Number(p.computed_total ?? 0);
        const diff = Math.abs(written - computed);

        allowedAmountsCentavos.push(toCentavos(written));
        allowedAmountsCentavos.push(toCentavos(computed));
        allowedAmountsCentavos.push(toCentavos(diff));

        return {
          page_id: p.id,
          page_date: p.page_date,
          written_total: `₱${written.toFixed(2)}`,
          computed_total: `₱${computed.toFixed(2)}`,
          diff: `₱${diff.toFixed(2)}`,
        };
      });

      const cards: AskResultCards = {
        discrepancy_pages: cardItems,
      };

      return {
        toolName,
        result: {
          has_discrepancies: cardItems.length > 0,
          discrepancy_count: cardItems.length,
          pages: cardItems,
        },
        cards,
        allowedAmountsCentavos,
      };
    }

    case "get_store_summary": {
      const [customersRes, entriesRes, storeItemsRes] = await Promise.all([
        listCustomersWithBalances(ctx.supabase),
        ctx.supabase
          .from("entries")
          .select("id, amount, unapplied_amount, entry_type, confirmed_by_user, created_at")
          .eq("confirmed_by_user", true)
          .order("created_at", { ascending: false })
          .limit(300),
        ctx.supabase.from("store_items").select("normalized_name, stock_qty"),
      ]);

      const liquidityEntries: LiquidityEntry[] = (entriesRes.data || []).map((e) => ({
        id: e.id,
        amount: Number(e.amount) - Number(e.unapplied_amount ?? 0),
        entry_type: e.entry_type,
        confirmed_by_user: e.confirmed_by_user,
        created_at: e.created_at,
      }));

      const health = computeLiquidityHealth(liquidityEntries);
      const settledCustomersCount = customersRes.customers.filter((c) => c.balance <= 0).length;
      const totalCustomersCount = customersRes.customers.length;
      const storeItems = storeItemsRes.data || [];
      const inventoryItemCount = storeItems.length;
      const lowStockCount = storeItems.filter((i) => Number(i.stock_qty ?? 0) <= 5).length;

      allowedAmountsCentavos.push(toCentavos(health.totalCash));
      allowedAmountsCentavos.push(toCentavos(health.totalCredit));
      allowedAmountsCentavos.push(toCentavos(health.totalVolume));
      allowedAmountsCentavos.push(toCentavos(customersRes.totalStoreUtang));

      const cards: AskResultCards = {
        store_summary: {
          liquidity_status: health.status,
          cash_sales: `₱${health.totalCash.toFixed(2)}`,
          credit_sales: `₱${health.totalCredit.toFixed(2)}`,
          total_volume: `₱${health.totalVolume.toFixed(2)}`,
          debtor_count: customersRes.activeDebtorCount,
          settled_count: settledCustomersCount,
          total_customers: totalCustomersCount,
          inventory_item_count: inventoryItemCount,
          low_stock_count: lowStockCount,
        },
      };

      return {
        toolName,
        result: {
          liquidity_status: health.status,
          cash_ratio_pct: health.cashRatioPercent,
          credit_ratio_pct: health.creditRatioPercent,
          cash_volume: `₱${health.totalCash.toFixed(2)}`,
          credit_volume: `₱${health.totalCredit.toFixed(2)}`,
          total_volume: `₱${health.totalVolume.toFixed(2)}`,
          total_customer_utang: `₱${customersRes.totalStoreUtang.toFixed(2)}`,
          active_debtors: customersRes.activeDebtorCount,
          settled_customers_count: settledCustomersCount,
          total_customers_count: totalCustomersCount,
          inventory_item_count: inventoryItemCount,
          low_stock_count: lowStockCount,
        },
        cards,
        allowedAmountsCentavos,
      };
    }

    case "list_customers_by_payment_status": {
      const statusArg = rawArgs.status;
      const status: "paid" | "unpaid" | "all" =
        statusArg === "paid" || statusArg === "unpaid" || statusArg === "all"
          ? statusArg
          : "unpaid";
      const limit = Math.min(25, Math.max(1, typeof rawArgs.limit === "number" ? rawArgs.limit : 10));

      const { customers } = await listCustomersWithBalances(ctx.supabase);
      const filtered = customers
        .filter((c) => {
          if (status === "paid") return c.balance <= 0;
          if (status === "unpaid") return c.balance > 0;
          return true;
        })
        .sort((a, b) => {
          if (status === "paid") return b.total_payment - a.total_payment;
          return b.balance - a.balance;
        })
        .slice(0, limit);

      let totalBalanceCentavos = 0;
      const safeList = filtered.map((c) => {
        const balC = toCentavos(c.balance);
        const paidC = toCentavos(c.total_payment);
        const creditC = toCentavos(c.total_credit);
        totalBalanceCentavos += balC;
        allowedAmountsCentavos.push(balC, paidC, creditC);

        return {
          id: c.id,
          name: c.name,
          balance: `₱${c.balance.toFixed(2)}`,
          total_paid: `₱${c.total_payment.toFixed(2)}`,
          total_credit: `₱${c.total_credit.toFixed(2)}`,
          is_settled: c.balance <= 0,
        };
      });
      allowedAmountsCentavos.push(totalBalanceCentavos);

      return {
        toolName,
        result: {
          status,
          count: safeList.length,
          total_balance: `₱${toPesos(totalBalanceCentavos).toFixed(2)}`,
          customers: safeList,
        },
        cards: {
          payment_status_customers: {
            status,
            customers: safeList,
          },
        },
        allowedAmountsCentavos,
      };
    }

    case "list_recent_transactions": {
      const limit = Math.min(25, Math.max(1, typeof rawArgs.limit === "number" ? rawArgs.limit : 10));
      const entryTypeArg = rawArgs.entry_type;

      const [customersRes, entriesRes] = await Promise.all([
        listCustomersWithBalances(ctx.supabase),
        ctx.supabase
          .from("entries")
          .select("id, customer_id, extracted_customer_name, item, amount, entry_type, created_at")
          .eq("confirmed_by_user", true)
          .order("created_at", { ascending: false })
          .limit(limit * 2),
      ]);

      const nameById = new Map(customersRes.customers.map((c) => [c.id, c.name]));
      const filteredRows = (entriesRes.data || [])
        .filter((e) =>
          entryTypeArg === "credit" || entryTypeArg === "payment" || entryTypeArg === "cash_sale"
            ? e.entry_type === entryTypeArg
            : true
        )
        .slice(0, limit);

      const transactions = filteredRows.map((e) => {
        const amt = Number(e.amount);
        allowedAmountsCentavos.push(toCentavos(amt));
        return {
          id: e.id,
          customer_name:
            (e.customer_id ? nameById.get(e.customer_id) : null) ||
            e.extracted_customer_name ||
            "Walk-in Cash Sale",
          item: e.item,
          amount: `₱${amt.toFixed(2)}`,
          entry_type: e.entry_type,
          date: e.created_at,
        };
      });

      return {
        toolName,
        result: {
          count: transactions.length,
          transactions,
        },
        cards: {
          recent_transactions: transactions,
        },
        allowedAmountsCentavos,
      };
    }

    case "list_inventory_and_sales": {
      const limit = Math.min(30, Math.max(1, typeof rawArgs.limit === "number" ? rawArgs.limit : 12));
      const { data: rawItems } = await ctx.supabase
        .from("store_items")
        .select("name, unit_price, cost_price, stock_qty")
        .order("stock_qty", { ascending: true });

      const allItems = rawItems || [];
      const lowStockCount = allItems.filter((i) => Number(i.stock_qty ?? 0) <= 5).length;

      const items = allItems.slice(0, limit).map((i) => {
        const unit = Number(i.unit_price ?? 0);
        const cost = Number(i.cost_price ?? 0);
        const stock = Number(i.stock_qty ?? 0);
        allowedAmountsCentavos.push(toCentavos(unit), toCentavos(cost));
        return {
          name: i.name,
          unit_price: `₱${unit.toFixed(2)}`,
          cost_price: `₱${cost.toFixed(2)}`,
          stock_qty: stock,
          is_low_stock: stock <= 5,
        };
      });

      return {
        toolName,
        result: {
          total_items: allItems.length,
          low_stock_count: lowStockCount,
          items,
        },
        cards: {
          inventory_snapshot: {
            total_items: allItems.length,
            low_stock_count: lowStockCount,
            items,
          },
        },
        allowedAmountsCentavos,
      };
    }

    default:
      return {
        toolName,
        result: { error: `Unknown tool: ${toolName}` },
        allowedAmountsCentavos: [],
      };
  }
}
