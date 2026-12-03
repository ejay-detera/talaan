import { expect, it } from "vitest";
import { computeMargin, lineCostCentavos, priceAnomaly } from "../margin";
import type { SummaryLedgerRow } from "../summary";

it("releases the proportional cost of collections across reporting periods", () => {
  const base = { page_id: null, created_at: "2026-11-20T02:00:00Z", customer_id: "customer",
    customer_name: "Customer", item: "Rice", quantity: 1, unit_price: 3, confirmed_by_user: true, cost_price: 1 };
  const rows: SummaryLedgerRow[] = [
    { ...base, id: "credit", page_date: "2026-11-20", entry_type: "credit", amount: 3 },
    { ...base, id: "partial", page_date: "2026-12-02", entry_type: "payment", amount: 2, unapplied_amount: 1 },
    { ...base, id: "cash", page_date: "2026-12-02", entry_type: "cash", amount: 3 },
    { ...base, id: "unknown", page_date: "2026-12-02", entry_type: "cash", cost_price: null, amount: 3 },
  ];
  expect(computeMargin(rows, "7d", new Date("2026-12-03T01:00Z"))).toMatchObject({
    profitCentavos: 267, tiedCostCentavos: 67, unknownRows: 1,
  });
});

it("rounds half centavos up per line and includes the 20% boundary", () => {
  expect(lineCostCentavos(0.5, 0.01)).toBe(1);
  expect(lineCostCentavos(0.25, 39.99)).toBe(1000);
  expect(priceAnomaly(12, 10)).toBe(true);
  expect(priceAnomaly(11.99, 10)).toBe(false);
});
