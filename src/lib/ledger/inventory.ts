import { normalizeItemName } from "./margin";

export const LOW_STOCK_THRESHOLD = 5;

export type StockSeverity = "ok" | "low" | "negative";

export interface StockDeductionEntry {
  item: string;
  quantity?: number | null;
  entry_type: string;
}

export interface StockCatalogSnapshot {
  name?: string;
  normalized_name: string;
  stock_qty?: number | null;
}

export interface StockImpactItem {
  normalized_name: string;
  name: string;
  deductedQty: number;
  currentStock: number;
  nextStock: number;
  status: StockSeverity;
}

export interface StockAlertsPayload {
  low: Array<{ normalized_name: string; name: string; stock_qty: number }>;
  negative: Array<{ normalized_name: string; name: string; stock_qty: number }>;
}

export function getStockSeverity(stockQty: number): StockSeverity {
  if (stockQty < 0) return "negative";
  if (stockQty <= LOW_STOCK_THRESHOLD) return "low";
  return "ok";
}

function roundQty(value: number): number {
  return Math.round(value * 100) / 100;
}

export function projectPageStockImpact(
  entries: StockDeductionEntry[],
  catalogItems: StockCatalogSnapshot[]
): {
  deductions: StockImpactItem[];
  low: StockImpactItem[];
  negative: StockImpactItem[];
  byNormalizedName: Map<string, StockImpactItem>;
} {
  const catalogMap = new Map<string, StockCatalogSnapshot>();
  for (const item of catalogItems) {
    catalogMap.set(item.normalized_name, item);
  }

  const qtyByKey = new Map<string, number>();
  for (const entry of entries) {
    if (entry.entry_type !== "credit" && entry.entry_type !== "cash_sale") continue;
    const key = normalizeItemName(entry.item);
    if (!key || !catalogMap.has(key)) continue;
    const qty = entry.quantity != null && Number.isFinite(entry.quantity) && entry.quantity > 0 ? entry.quantity : 1;
    qtyByKey.set(key, roundQty((qtyByKey.get(key) ?? 0) + qty));
  }

  const deductions: StockImpactItem[] = [];
  const low: StockImpactItem[] = [];
  const negative: StockImpactItem[] = [];
  const byNormalizedName = new Map<string, StockImpactItem>();

  for (const [key, deductedQty] of qtyByKey.entries()) {
    const cat = catalogMap.get(key)!;
    const currentStock = Number(cat.stock_qty ?? 0);
    const nextStock = roundQty(currentStock - deductedQty);
    const status = getStockSeverity(nextStock);
    const impact: StockImpactItem = {
      normalized_name: key,
      name: cat.name?.trim() || key,
      deductedQty,
      currentStock,
      nextStock,
      status,
    };
    deductions.push(impact);
    byNormalizedName.set(key, impact);
    if (status === "negative") negative.push(impact);
    else if (status === "low") low.push(impact);
  }

  return { deductions, low, negative, byNormalizedName };
}
