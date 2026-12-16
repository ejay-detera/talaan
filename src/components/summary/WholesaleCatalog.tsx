"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmActionModal } from "@/components/shared/ConfirmActionModal";
import { LOW_STOCK_THRESHOLD } from "@/lib/ledger/inventory";
import { toast } from "@/lib/toast";
import type { Database } from "@/types/database";
import type { SummaryLedgerRow } from "@/lib/ledger/summary";

export type StoreItem = Database["public"]["Tables"]["store_items"]["Row"];
const inputStyle = "min-h-12 w-full rounded-row border border-rule bg-sheet px-3";

type PendingCatalogSave =
  | {
      kind: "item";
      store_id: string;
      name: string;
      unit_price: number;
      cost_price: number;
      stock_qty: number;
    }
  | {
      kind: "history";
      entry_id: string;
      cost_price: number;
      receipt_reference: string;
    };

export function WholesaleCatalog({
  storeId,
  items,
  rows,
}: {
  storeId: string;
  items: StoreItem[];
  rows: SummaryLedgerRow[];
}) {
  const router = useRouter();
  const [item, setItem] = useState({ name: "", unit_price: "", cost_price: "", stock_qty: "" });
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingSave, setPendingSave] = useState<PendingCatalogSave | null>(null);
  const unpriced = rows.filter((row) => row.entry_type !== "payment" && row.cost_price == null);

  async function executeSave(data: PendingCatalogSave) {
    setBusy(true);
    try {
      const response = await fetch("/api/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not save the cost.");
      setStatus("Cost saved.");
      toast.success("Wholesale cost saved.");
      if (data.kind === "item" && data.stock_qty <= LOW_STOCK_THRESHOLD) {
        toast.warning(`Low stock warning: ${data.name} has ${data.stock_qty} pcs left.`);
      }
      setPendingSave(null);
      router.refresh();
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Could not save the cost.";
      setStatus(msg);
      toast.error(msg);
      setPendingSave(null);
    } finally {
      setBusy(false);
    }
  }

  function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const unitPrice = Number(item.unit_price);
    const costPrice = Number(item.cost_price);
    const stockQty = Number(item.stock_qty);
    if (!item.name.trim()) {
      toast.error("Enter the item name.");
      return;
    }
    if (!item.unit_price.trim() || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      toast.error("Retail price must be greater than 0.");
      return;
    }
    if (!item.cost_price.trim() || !Number.isFinite(costPrice) || costPrice <= 0) {
      toast.error("Wholesale cost must be greater than 0.");
      return;
    }
    if (!item.stock_qty.trim() || !Number.isInteger(stockQty) || stockQty <= 0) {
      toast.error("Stock count must be a whole number of 1 or more.");
      return;
    }

    setPendingSave({
      kind: "item",
      store_id: storeId,
      name: item.name.trim(),
      unit_price: Math.round(unitPrice * 100) / 100,
      cost_price: Math.round(costPrice * 100) / 100,
      stock_qty: stockQty,
    });
  }

  function saveHistory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const entryId = String(form.get("entry") ?? "");
    const costPrice = Number(form.get("cost"));
    const receiptRef = String(form.get("receipt") ?? "").trim();
    if (!Number.isFinite(costPrice) || costPrice <= 0 || !receiptRef) {
      toast.error("Enter a positive unit cost and receipt reference.");
      return;
    }
    setPendingSave({
      kind: "history",
      entry_id: entryId,
      cost_price: Math.round(costPrice * 100) / 100,
      receipt_reference: receiptRef,
    });
  }

  return (
    <details className="print:hidden rounded-sheet border border-rule bg-sheet p-4">
      <summary className="min-h-12 cursor-pointer py-3 font-display text-lg font-bold">Wholesale catalog</summary>
      <div className="mb-3 flex justify-end">
        <Link href="/inventory" className="text-xs font-bold text-ink underline underline-offset-4 hover:text-ink/80">
          Open full Inventory tab &rarr;
        </Link>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={saveItem} className="space-y-3">
          {items.length > 0 && (
            <label className="grid gap-1">
              Load a catalog item
              <select
                className={inputStyle}
                defaultValue=""
                onChange={(event) => {
                  const match = items.find((entry) => entry.normalized_name === event.target.value);
                  setItem(
                    match
                      ? {
                          name: match.name,
                          unit_price: Number(match.unit_price) > 0 ? String(match.unit_price) : "",
                          cost_price: Number(match.cost_price) > 0 ? String(match.cost_price) : "",
                          stock_qty: Number(match.stock_qty ?? 0) > 0 ? String(match.stock_qty) : "",
                        }
                      : { name: "", unit_price: "", cost_price: "", stock_qty: "" }
                  );
                }}
              >
                <option value="">New item</option>
                {items.map((entry) => (
                  <option key={entry.normalized_name} value={entry.normalized_name}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="grid gap-1">
            Item name
            <input
              required
              maxLength={120}
              className={inputStyle}
              value={item.name}
              onChange={(event) => setItem({ ...item, name: event.target.value })}
            />
          </label>
          <div className="grid grid-cols-3 gap-2">
            {([
              ["unit_price", "Retail price"],
              ["cost_price", "Wholesale cost"],
            ] as const).map(([field, label]) => (
              <label key={field} className="grid min-w-0 gap-1">
                {label}
                <input
                  required
                  type="number"
                  min="0.01"
                  max="99999999.99"
                  step="0.01"
                  placeholder="Enter"
                  className={inputStyle}
                  value={item[field]}
                  onChange={(event) => setItem({ ...item, [field]: event.target.value })}
                />
              </label>
            ))}
            <label className="grid min-w-0 gap-1">
              Stock
              <input
                required
                type="number"
                min="1"
                max="1000000"
                step="1"
                placeholder="Qty"
                className={inputStyle}
                value={item.stock_qty}
                onChange={(event) => setItem({ ...item, stock_qty: event.target.value })}
              />
            </label>
          </div>
          <button disabled={busy} className="min-h-12 rounded-row bg-ink px-4 font-bold text-sheet cursor-pointer">
            Save item
          </button>
        </form>
        {unpriced.length > 0 && (
          <form onSubmit={saveHistory} className="space-y-3">
            <label className="grid gap-1">
              Sale missing its original cost
              <select required name="entry" defaultValue="" className={inputStyle}>
                <option value="" disabled>
                  Choose an unpriced sale
                </option>
                {unpriced.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.page_date ?? entry.created_at?.slice(0, 10)} · {entry.item} · ₱{entry.amount.toFixed(2)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1">
              Original unit cost
              <input required name="cost" type="number" min="0.01" max="99999999.99" step="0.01" placeholder="Enter cost" className={inputStyle} />
            </label>
            <label className="grid gap-1">
              Verified receipt reference
              <input required name="receipt" maxLength={160} className={inputStyle} />
            </label>
            <button disabled={busy} className="min-h-12 rounded-row border border-ink px-4 font-bold text-ink cursor-pointer">
              Save original cost
            </button>
          </form>
        )}
      </div>
      {status && <p className="mt-3" role="status">{status}</p>}

      <ConfirmActionModal
        isOpen={pendingSave !== null}
        title={pendingSave?.kind === "item" ? "Save Inventory Item?" : "Save Historical Cost?"}
        message={
          pendingSave?.kind === "item"
            ? `Are you sure you want to save "${pendingSave.name}" (Retail ₱${pendingSave.unit_price.toFixed(2)}, Cost ₱${pendingSave.cost_price.toFixed(2)}, Stock ${pendingSave.stock_qty} pcs) to inventory?`
            : pendingSave?.kind === "history"
            ? `Are you sure you want to save original unit cost ₱${pendingSave.cost_price.toFixed(2)} (${pendingSave.receipt_reference})?`
            : ""
        }
        confirmLabel="Yes, Save"
        variant={pendingSave?.kind === "item" && pendingSave.stock_qty <= LOW_STOCK_THRESHOLD ? "warning" : "default"}
        busy={busy}
        onCancel={() => setPendingSave(null)}
        onConfirm={() => {
          if (pendingSave) void executeSave(pendingSave);
        }}
      />
    </details>
  );
}
