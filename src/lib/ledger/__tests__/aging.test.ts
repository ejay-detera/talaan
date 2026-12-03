import { describe, expect, it } from "vitest";
import { computeAging } from "../aging";

const credit = (id: string, date: string, amount: number) => ({
  id, item: id, entry_type: "credit" as const, amount, page_date: date,
  created_at: `${date}T01:00:00Z`,
});

describe("confirmed customer aging", () => {
  it("applies payments oldest first, reconciles buckets, and holds excess", () => {
    const result = computeAging([
      credit("older", "2026-10-20", 20), credit("recent", "2026-11-24", 30),
      { ...credit("payment", "2026-11-25", 35), entry_type: "payment", unapplied_amount: 5 },
    ], "2026-12-03");

    expect(result.buckets).toEqual([0, 2000, 0, 0]);
    expect(result.unappliedCentavos).toBe(500);
    expect(result.averageDaysToSettle).toBe(36);
    expect(result.allocations.map(({ lot, paidCentavos }) => [lot.row.id, paidCentavos]))
      .toEqual([["older", 2000], ["recent", 1000]]);
  });

  it("uses local counter dates and carries earlier legacy payments into later lots", () => {
    const result = computeAging([
      { ...credit("legacy", "2026-11-05", 2), entry_type: "payment" },
      { ...credit("new", "2026-11-25", 3), page_date: null, created_at: "2026-11-24T17:00:00Z" },
      credit("future", "2026-12-04", 2),
    ], "2026-12-03");

    expect(result.buckets).toEqual([0, 100, 0, 0]);
    expect(result.unappliedCentavos).toBe(0);
  });

  it("uses inclusive bucket boundaries and releases held credit only on explicit application", () => {
    const result = computeAging([
      { ...credit("held", "2026-11-01", 2), entry_type: "payment", unapplied_amount: 2 },
      credit("31+", "2026-11-02", 2), credit("15–30", "2026-11-03", 4),
      credit("8–14", "2026-11-19", 8), credit("0–7", "2026-11-26", 16),
      { ...credit("apply", "2026-11-27", 1), entry_type: "payment", application_source_id: "held" },
    ], "2026-12-03");
    expect(result.buckets).toEqual([1600, 800, 400, 100]);
    expect(result.unappliedCentavos).toBe(100);
  });
});
