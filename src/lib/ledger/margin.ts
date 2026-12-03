import { computeAging, entryDay, ledgerDay, type AgingRow } from "./aging";
import { toCentavos } from "./math";
import type { SummaryLedgerRow, SummaryPeriod } from "./summary";

function roundedRatio(value: number, numerator: number, denominator: number): number {
  const divisor = BigInt(denominator);
  const result = Number((BigInt(value) * BigInt(numerator) + divisor / BigInt(2)) / divisor);
  if (!Number.isSafeInteger(result)) throw new RangeError("Calculated cost exceeds exact centavo precision.");
  return result;
}

export function lineCostCentavos(quantity: number, unitCost: number): number {
  return roundedRatio(toCentavos(unitCost), toCentavos(quantity), 100);
}

export function normalizeItemName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function priceAnomaly(scanned: number, catalog: number): boolean {
  const expected = toCentavos(catalog);
  const delta = Math.abs(toCentavos(scanned) - expected);
  return delta > 0 && delta * 5 >= expected;
}

export function computeMargin(rows: SummaryLedgerRow[], period: SummaryPeriod, now = new Date()) {
  const asOf = ledgerDay(now);
  const cutoff = period === "all" ? "" : new Date(Date.parse(asOf) - (period === "7d" ? 6 : 29) * 86_400_000).toISOString().slice(0, 10);
  const costs = new Map<string, number>();
  const unknownRows = new Set<string>();
  const groups = new Map<string, AgingRow[]>();
  let profitCentavos = 0;
  let knownRevenueCentavos = 0;
  let tiedCostCentavos = 0;

  for (const row of rows) {
    if (!row.confirmed_by_user || (!row.page_date && !row.created_at)) continue;
    const created_at = row.created_at ?? `${row.page_date}T00:00:00+08:00`;
    const date = entryDay({ ...row, created_at });
    if (date > asOf) continue;
    if (row.entry_type !== "payment" && row.cost_price != null && row.quantity != null) {
      costs.set(row.id, lineCostCentavos(row.quantity, row.cost_price));
    }
    if (row.entry_type === "cash") {
      if (date < cutoff) continue;
      const cost = costs.get(row.id);
      if (cost == null) unknownRows.add(row.id);
      else {
        const revenue = toCentavos(row.amount);
        knownRevenueCentavos += revenue;
        profitCentavos += revenue - cost;
      }
      continue;
    }
    if (!row.customer_id) continue;
    const entries = groups.get(row.customer_id) ?? [];
    entries.push({ ...row, created_at, entry_type: row.entry_type });
    groups.set(row.customer_id, entries);
  }

  for (const entries of groups.values()) {
    const aging = computeAging(entries, asOf);
    for (const { lot, date, paidCentavos, cumulativeCentavos } of aging.allocations) {
      if (date < cutoff) continue;
      const cost = costs.get(lot.row.id);
      if (cost == null) unknownRows.add(lot.row.id);
      else {
        knownRevenueCentavos += paidCentavos;
        profitCentavos += paidCentavos
          - roundedRatio(cost, cumulativeCentavos, lot.originalCentavos)
          + roundedRatio(cost, cumulativeCentavos - paidCentavos, lot.originalCentavos);
      }
    }
    for (const lot of aging.openLots) {
      const cost = costs.get(lot.row.id);
      if (cost == null) unknownRows.add(lot.row.id);
      else tiedCostCentavos += cost - roundedRatio(cost, lot.originalCentavos - lot.openCentavos, lot.originalCentavos);
    }
  }

  return { profitCentavos, tiedCostCentavos, unknownRows: unknownRows.size,
    marginPercent: knownRevenueCentavos > 0 ? profitCentavos / knownRevenueCentavos * 100 : null };
}
