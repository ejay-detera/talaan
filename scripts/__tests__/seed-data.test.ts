import { describe, expect, it } from "vitest";
import { checkRowDiscrepancy, toCentavos } from "../../src/lib/ledger/math";
import { buildSyntheticSeedDataset } from "../lib/seed-data";

describe("synthetic 50-record seed dataset (T-025)", () => {
  it("builds exactly 5 synthetic stores, 20 customers, 10 pages, and 50 entries", () => {
    const dataset = buildSyntheticSeedDataset();

    expect(dataset.stores).toHaveLength(5);
    expect(dataset.customers).toHaveLength(20);
    expect(dataset.pages).toHaveLength(10);
    expect(dataset.entries).toHaveLength(50);
    expect(dataset.auditLogs.length).toBeGreaterThanOrEqual(10);
  });

  it("uses exclusively @talaan.test owner emails and unique customer names per store", () => {
    const dataset = buildSyntheticSeedDataset();
    for (const store of dataset.stores) {
      expect(store.ownerEmail.endsWith("@talaan.test")).toBe(true);
      const storeCustomers = dataset.customers.filter((c) => c.store_id === store.id);
      expect(storeCustomers).toHaveLength(4);
      const normSet = new Set(storeCustomers.map((c) => c.normalized_name));
      expect(normSet.size).toBe(4);
    }
  });

  it("maintains centavo-exact arithmetic and includes credit, payment, and cash_sale entries", () => {
    const dataset = buildSyntheticSeedDataset();
    const types = new Set(dataset.entries.map((e) => e.entry_type));
    expect(types).toEqual(new Set(["credit", "payment", "cash_sale"]));

    for (const entry of dataset.entries) {
      expect(entry.amount).toBeGreaterThan(0);
      if (!entry.line_discrepancy && entry.quantity !== null && entry.unit_price !== null) {
        expect(checkRowDiscrepancy(entry.quantity, entry.unit_price, entry.amount)).toBe(false);
      }
      if (entry.entry_type !== "cash_sale" && entry.confirmed_by_user) {
        expect(entry.customer_id).not.toBeNull();
      }
    }

    const confirmedPages = dataset.pages.filter((p) => p.status === "confirmed");
    const reviewPages = dataset.pages.filter((p) => p.status === "needs_review");
    expect(confirmedPages).toHaveLength(9);
    expect(reviewPages).toHaveLength(1);
    expect(reviewPages[0].has_page_discrepancy).toBe(true);

    for (const page of confirmedPages) {
      const pageEntries = dataset.entries.filter((e) => e.page_id === page.id);
      const sumCentavos = pageEntries.reduce((acc, e) => acc + toCentavos(e.amount), 0);
      expect(toCentavos(page.computed_total)).toBe(sumCentavos);
    }
  });

  it("is deterministic across repeated calls for idempotent seeding", () => {
    const a = buildSyntheticSeedDataset();
    const b = buildSyntheticSeedDataset();
    expect(a.entries.map((e) => e.id)).toEqual(b.entries.map((e) => e.id));
  });
});
