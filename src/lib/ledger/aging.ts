import type { CustomerLedgerEntry } from "@/types/ledger";
import { toCentavos } from "./math";

export type AgingRow = Pick<CustomerLedgerEntry, "id" | "item" | "entry_type" | "amount" | "page_date" | "created_at" | "unapplied_amount" | "application_source_id">;

const dayMilliseconds = 86_400_000;
const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" });

export function ledgerDay(date: Date = new Date()): string {
  return localDate.format(date);
}

export function entryDay(row: Pick<AgingRow, "page_date" | "created_at">): string {
  return row.page_date ?? ledgerDay(new Date(row.created_at));
}

function daysBetween(start: string, end: string): number {
  return (Date.parse(end) - Date.parse(start)) / dayMilliseconds;
}

interface Lot {
  row: AgingRow;
  date: string;
  originalCentavos: number;
  openCentavos: number;
}

interface Allocation {
  lot: Lot;
  date: string;
  paidCentavos: number;
  cumulativeCentavos: number;
}

/** Rows are confirmed, from one customer, and include the complete history through the cutoff. */
export function computeAging(rows: AgingRow[], asOf = ledgerDay()) {
  const ordered = rows.filter((row) => row.entry_type !== "cash_sale")
    .map((row) => ({ row, date: entryDay(row), centavos: toCentavos(row.amount) }))
    .filter(({ date, centavos }) => date <= asOf && centavos > 0)
    .sort((a, b) => a.date.localeCompare(b.date)
      || Date.parse(a.row.created_at) - Date.parse(b.row.created_at)
      || a.row.id.localeCompare(b.row.id));
  const lots: Lot[] = [];
  const allocations: Allocation[] = [];
  let firstOpen = 0;
  let available = 0;
  let held = 0;
  let settlementDays = 0;
  let settledCount = 0;

  for (const { row, date, centavos } of ordered) {
    if (row.entry_type === "credit") {
      lots.push({ row, date, originalCentavos: centavos, openCentavos: centavos });
    } else {
      const heldOnPayment = toCentavos(row.unapplied_amount ?? 0);
      available += centavos - heldOnPayment;
      held += row.application_source_id ? -centavos : heldOnPayment;
    }

    while (available > 0 && firstOpen < lots.length) {
      const lot = lots[firstOpen];
      const paidCentavos = Math.min(available, lot.openCentavos);
      available -= paidCentavos;
      lot.openCentavos -= paidCentavos;
      allocations.push({ lot, date, paidCentavos, cumulativeCentavos: lot.originalCentavos - lot.openCentavos });
      if (lot.openCentavos === 0) {
        settlementDays += daysBetween(lot.date, date);
        settledCount++;
        firstOpen++;
      }
    }
  }

  const openLots = lots.slice(firstOpen).map((lot) => ({ ...lot, ageDays: daysBetween(lot.date, asOf) }));
  const buckets = [0, 0, 0, 0];
  for (const lot of openLots) {
    const bucket = lot.ageDays <= 7 ? 0 : lot.ageDays <= 14 ? 1 : lot.ageDays <= 30 ? 2 : 3;
    buckets[bucket] += lot.openCentavos;
  }

  return {
    openLots, allocations, buckets,
    totalCentavos: buckets.reduce((total, amount) => total + amount, 0),
    unappliedCentavos: held + available,
    averageDaysToSettle: settledCount ? settlementDays / settledCount : null,
  };
}
