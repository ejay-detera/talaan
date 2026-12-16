import { describe, expect, it } from "vitest";
import { LOW_STOCK_THRESHOLD, projectPageStockImpact } from "../inventory";

describe("projectPageStockImpact", () => {
  it("subtracts credit and cash_sale quantities and ignores payment rows", () => {
    const impact = projectPageStockImpact(
      [
        { item: "Sardinas", quantity: 3, entry_type: "credit" },
        { item: "sardinas ", quantity: 2, entry_type: "cash_sale" },
        { item: "Bayad", quantity: 1, entry_type: "payment" },
        { item: "Coke Mismo", quantity: null, entry_type: "credit" },
      ],
      [
        { name: "Sardinas", normalized_name: "sardinas", stock_qty: 10 },
        { name: "Coke Mismo", normalized_name: "coke mismo", stock_qty: 4 },
      ]
    );

    expect(LOW_STOCK_THRESHOLD).toBe(5);
    expect(impact.deductions).toEqual([
      expect.objectContaining({
        normalized_name: "sardinas",
        name: "Sardinas",
        deductedQty: 5,
        currentStock: 10,
        nextStock: 5,
        status: "low",
      }),
      expect.objectContaining({
        normalized_name: "coke mismo",
        name: "Coke Mismo",
        deductedQty: 1,
        currentStock: 4,
        nextStock: 3,
        status: "low",
      }),
    ]);
    expect(impact.low).toHaveLength(2);
    expect(impact.negative).toHaveLength(0);
  });

  it("classifies negative stock separately from near-depletion low stock (0..5)", () => {
    const impact = projectPageStockImpact(
      [
        { item: "Lucky Me", quantity: 12, entry_type: "credit" },
        { item: "Kape", quantity: 4, entry_type: "credit" },
        { item: "Bigas", quantity: 2, entry_type: "credit" },
      ],
      [
        { name: "Lucky Me", normalized_name: "lucky me", stock_qty: 8 },
        { name: "Kape", normalized_name: "kape", stock_qty: 9 },
        { name: "Bigas", normalized_name: "bigas", stock_qty: 20 },
      ]
    );

    expect(impact.negative).toEqual([
      expect.objectContaining({
        normalized_name: "lucky me",
        nextStock: -4,
        status: "negative",
      }),
    ]);
    expect(impact.low).toEqual([
      expect.objectContaining({
        normalized_name: "kape",
        nextStock: 5,
        status: "low",
      }),
    ]);
  });
});
