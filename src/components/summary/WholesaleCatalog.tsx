"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import type { Database } from "@/types/database";
import type { SummaryLedgerRow } from "@/lib/ledger/summary";

export type StoreItem = Database["public"]["Tables"]["store_items"]["Row"];
const inputStyle = "min-h-12 w-full rounded-row border border-rule bg-sheet px-3";

export function WholesaleCatalog({ storeId, items, rows }: { storeId: string; items: StoreItem[]; rows: SummaryLedgerRow[] }) {
  const router = useRouter();
  const [item, setItem] = useState({ name: "", unit_price: "", cost_price: "", stock_qty: "0" });
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const unpriced = rows.filter((row) => row.entry_type !== "payment" && row.cost_price == null);

  async function save(data: object) {
    setBusy(true);
    try {
      const response = await fetch("/api/catalog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not save the cost.");
      setStatus("Cost saved.");
      toast.success("Wholesale cost saved.");
      router.refresh();
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Could not save the cost.";
      setStatus(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save({ kind: "item", store_id: storeId, name: item.name, unit_price: Number(item.unit_price), cost_price: Number(item.cost_price), stock_qty: Number(item.stock_qty || 0) });
  }

  function saveHistory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save({ kind: "history", entry_id: form.get("entry"), cost_price: Number(form.get("cost")), receipt_reference: form.get("receipt") });
  }

  return <details className="print:hidden rounded-sheet border border-rule bg-sheet p-4">
    <summary className="min-h-12 cursor-pointer py-3 font-display text-lg font-bold">Wholesale catalog</summary>
    <div className="mb-3 flex justify-end">
      <Link href="/inventory" className="text-xs font-bold text-ink underline underline-offset-4 hover:text-ink-hover">
        Open full Inventory tab →
      </Link>
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <form onSubmit={saveItem} className="space-y-3">
        {items.length > 0 && <label className="grid gap-1">Load a catalog item
          <select className={inputStyle} defaultValue="" onChange={(event) => {
            const match = items.find((entry) => entry.normalized_name === event.target.value);
            setItem(match ? { name: match.name, unit_price: String(match.unit_price), cost_price: String(match.cost_price), stock_qty: String(match.stock_qty ?? 0) }
              : { name: "", unit_price: "", cost_price: "", stock_qty: "0" });
          }}>
            <option value="">New item</option>
            {items.map((entry) => <option key={entry.normalized_name} value={entry.normalized_name}>{entry.name}</option>)}
          </select>
        </label>}
        <label className="grid gap-1">Item name<input required maxLength={120} className={inputStyle} value={item.name} onChange={(event) => setItem({ ...item, name: event.target.value })} /></label>
        <div className="grid grid-cols-3 gap-2">
          {([["unit_price", "Retail price"], ["cost_price", "Wholesale cost"]] as const).map(([field, label]) => <label key={field} className="grid min-w-0 gap-1">{label}
            <input required type="number" min="0" max="99999999.99" step="0.01" className={inputStyle} value={item[field]}
              onChange={(event) => setItem({ ...item, [field]: event.target.value })} />
          </label>)}
          <label className="grid min-w-0 gap-1">Stock
            <input required type="number" min="0" max="1000000" step="1" className={inputStyle} value={item.stock_qty}
              onChange={(event) => setItem({ ...item, stock_qty: event.target.value })} />
          </label>
        </div>
        <button disabled={busy} className="min-h-12 rounded-row bg-ink px-4 font-bold text-sheet">Save item</button>
      </form>
      {unpriced.length > 0 && <form onSubmit={saveHistory} className="space-y-3">
        <label className="grid gap-1">Sale missing its original cost
          <select required name="entry" defaultValue="" className={inputStyle}>
            <option value="" disabled>Choose an unpriced sale</option>
            {unpriced.map((entry) => <option key={entry.id} value={entry.id}>{entry.page_date ?? entry.created_at?.slice(0, 10)} · {entry.item} · ₱{entry.amount.toFixed(2)}</option>)}
          </select>
        </label>
        <label className="grid gap-1">Original unit cost<input required name="cost" type="number" min="0" max="99999999.99" step="0.01" className={inputStyle} /></label>
        <label className="grid gap-1">Verified receipt reference<input required name="receipt" maxLength={160} className={inputStyle} /></label>
        <button disabled={busy} className="min-h-12 rounded-row border border-ink px-4 font-bold text-ink">Save original cost</button>
      </form>}
    </div>
    {status && <p className="mt-3" role="status">{status}</p>}
  </details>;
}
