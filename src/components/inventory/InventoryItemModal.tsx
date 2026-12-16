"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Package, X } from "lucide-react";
import { useLockBodyScroll } from "@/hooks/useLockBodyScroll";
import { toast } from "@/lib/toast";

export interface InventoryItemRecord {
  store_id: string;
  name: string;
  normalized_name: string;
  unit_price: number;
  cost_price: number;
  stock_qty: number;
}

interface InitialInventoryItem {
  name?: string;
  unit_price?: number | null;
  cost_price?: number | null;
  stock_qty?: number | null;
}

interface InventoryItemModalProps {
  isOpen: boolean;
  storeId: string;
  initialItem?: InitialInventoryItem | null;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onSaved: (item: InventoryItemRecord) => void;
}

export function InventoryItemModal({
  isOpen,
  storeId,
  initialItem,
  title = "Save Inventory Item",
  subtitle = "Set the retail price, wholesale cost, and current store stock.",
  onClose,
  onSaved,
}: InventoryItemModalProps) {
  useLockBodyScroll(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const formKey = `${initialItem?.name ?? "new"}:${initialItem?.unit_price ?? ""}:${initialItem?.cost_price ?? ""}:${initialItem?.stock_qty ?? ""}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pencil/45 p-4 overflow-hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-modal-title"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-sheet border border-rule bg-sheet shadow-paper-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-rule px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-row border border-rule bg-paper text-ink">
              <Package className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="inventory-modal-title" className="font-display text-lg font-extrabold text-pencil">
                {title}
              </h2>
              <p className="text-xs text-sage mt-0.5">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-12 min-w-12 items-center justify-center rounded-row text-sage hover:bg-paper hover:text-pencil"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <InventoryItemForm
          key={formKey}
          storeId={storeId}
          initialItem={initialItem}
          onClose={onClose}
          onSaved={onSaved}
        />
      </div>
    </div>
  );
}

function InventoryItemForm({
  storeId,
  initialItem,
  onClose,
  onSaved,
}: {
  storeId: string;
  initialItem?: InitialInventoryItem | null;
  onClose: () => void;
  onSaved: (item: InventoryItemRecord) => void;
}) {
  const [name, setName] = useState(initialItem?.name ?? "");
  const [unitPrice, setUnitPrice] = useState(
    initialItem?.unit_price != null && Number.isFinite(initialItem.unit_price)
      ? String(initialItem.unit_price)
      : ""
  );
  const [costPrice, setCostPrice] = useState(
    initialItem?.cost_price != null && Number.isFinite(initialItem.cost_price)
      ? String(initialItem.cost_price)
      : ""
  );
  const [stockQty, setStockQty] = useState(
    initialItem?.stock_qty != null && Number.isFinite(initialItem.stock_qty)
      ? String(initialItem.stock_qty)
      : "0"
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    const parsedUnit = Number(unitPrice);
    const parsedCost = Number(costPrice);
    const parsedStock = Number(stockQty);

    if (!trimmedName) {
      setError("Enter the item name.");
      return;
    }
    if (!Number.isFinite(parsedUnit) || parsedUnit < 0) {
      setError("Enter a valid retail price.");
      return;
    }
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setError("Enter a valid wholesale cost.");
      return;
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      setError("Stock count must be a whole number of 0 or more.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "item",
          store_id: storeId,
          name: trimmedName,
          unit_price: Math.round(parsedUnit * 100) / 100,
          cost_price: Math.round(parsedCost * 100) / 100,
          stock_qty: parsedStock,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.item) {
        const msg = json?.error?.message || "Could not save inventory item.";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(`Saved ${json.item.name} to inventory.`);
      onSaved(json.item as InventoryItemRecord);
    } catch {
      const msg = "Network error while saving item.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5 px-5 py-4">
      <label className="grid gap-1 text-xs font-bold uppercase tracking-wider text-sage">
        Item name
        <input
          type="text"
          required
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., Lucky Me Pancit Canton"
          className="min-h-12 w-full rounded-row border border-rule bg-sheet px-3 text-sm font-semibold normal-case tracking-normal text-pencil focus:border-ink focus:outline-none"
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-xs font-bold uppercase tracking-wider text-sage">
          Retail price (₱)
          <input
            type="number"
            required
            min="0"
            max="99999999.99"
            step="0.01"
            value={unitPrice}
            onChange={(e) => setUnitPrice(e.target.value)}
            placeholder="0.00"
            className="min-h-12 w-full rounded-row border border-rule bg-sheet px-3 text-sm font-bold tabular-nums normal-case tracking-normal text-pencil focus:border-ink focus:outline-none"
          />
        </label>

        <label className="grid gap-1 text-xs font-bold uppercase tracking-wider text-sage">
          Wholesale cost (₱)
          <input
            type="number"
            required
            min="0"
            max="99999999.99"
            step="0.01"
            value={costPrice}
            onChange={(e) => setCostPrice(e.target.value)}
            placeholder="0.00"
            className="min-h-12 w-full rounded-row border border-rule bg-sheet px-3 text-sm font-bold tabular-nums normal-case tracking-normal text-pencil focus:border-ink focus:outline-none"
          />
        </label>
      </div>

      <label className="grid gap-1 text-xs font-bold uppercase tracking-wider text-sage">
        Current stock (pieces)
        <input
          type="number"
          required
          min="0"
          max="1000000"
          step="1"
          value={stockQty}
          onChange={(e) => setStockQty(e.target.value)}
          placeholder="0"
          className="min-h-12 w-full rounded-row border border-rule bg-sheet px-3 text-sm font-bold tabular-nums normal-case tracking-normal text-pencil focus:border-ink focus:outline-none"
        />
      </label>

      {error && (
        <p className="rounded-row border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red" role="alert">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-row border border-rule bg-sheet px-4 text-sm font-bold text-pencil hover:bg-paper"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="min-h-12 rounded-row bg-ink px-5 text-sm font-bold text-sheet hover:bg-ink-hover disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save to Inventory"}
        </button>
      </div>
    </form>
  );
}
