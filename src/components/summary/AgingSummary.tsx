import { computeAging, type AgingRow } from "@/lib/ledger/aging";
import type { SummaryLedgerRow } from "@/lib/ledger/summary";
import { Amount } from "@/components/shared/Amount";

export function AgingSummary({ rows }: { rows: SummaryLedgerRow[] }) {
  const grouped = new Map<string, AgingRow[]>();
  for (const row of rows) {
    if (!row.confirmed_by_user || !row.customer_id || row.entry_type === "cash" || !row.created_at) continue;
    const entries = grouped.get(row.customer_id) ?? [];
    entries.push({ ...row, entry_type: row.entry_type, created_at: row.created_at });
    grouped.set(row.customer_id, entries);
  }
  const totals = [0, 0, 0, 0];
  for (const rows of grouped.values()) computeAging(rows).buckets.forEach((amount, index) => { totals[index] += amount; });

  return <section className="rounded-sheet border border-rule bg-sheet p-4">
    <h2 className="font-display text-lg font-bold">Accounts receivable aging</h2>
    <p className="text-sm text-muted">Outstanding balances as of today</p>
    <table className="mt-2 w-full border-collapse text-left">
      <thead><tr className="text-muted"><th scope="col">Purchase age</th><th scope="col" className="text-right">Amount owed</th></tr></thead>
      <tbody>{["0–7 days", "8–14 days", "15–30 days", "31+ days"].map((label, index) => <tr key={label} className="border-t border-rule">
        <th scope="row" className="py-2 font-normal">{label}</th>
        <td className="text-right"><Amount amount={totals[index] / 100} /></td>
      </tr>)}</tbody>
    </table>
  </section>;
}
