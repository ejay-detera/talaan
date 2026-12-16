"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, AlertTriangle, Package, X } from "lucide-react";
import { useLockBodyScroll } from "@/hooks/useLockBodyScroll";
import { ConfirmActionModal } from "@/components/shared/ConfirmActionModal";
import { LOW_STOCK_THRESHOLD } from "@/lib/ledger/inventory";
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

interface ValidatedItemPayload {
  name: string;
  unit_price: number;
  cost_price: number;
  stock_qty: number;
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
        className="w-full max-w-lg overflow-hidden rounded-sheet border border-rule bg-sheet shadow-paper-lg"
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
              <p className="text-xs text-muted mt-0.5">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-12 min-w-12 items-center justify-center rounded-row text-muted hover:bg-paper hover:text-pencil cursor-pointer"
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
  const isEditing = Boolean(initialItem?.name?.trim());
  const existingStock =
    initialItem?.stock_qty != null && Number.isFinite(initialItem.stock_qty)
      ? initialItem.stock_qty
      : null;

  const [name, setName] = useState(initialItem?.name ?? "");
  const [unitPrice, setUnitPrice] = useState(
    initialItem?.unit_price != null && Number.isFinite(initialItem.unit_price) && initialItem.unit_price > 0
      ? String(initialItem.unit_price)
      : ""
  );
  const [costPrice, setCostPrice] = useState(
    initialItem?.cost_price != null && Number.isFinite(initialItem.cost_price) && initialItem.cost_price > 0
      ? String(initialItem.cost_price)
      : ""
  );
  const [stockQty, setStockQty] = useState(
    existingStock != null && existingStock > 0 ? String(existingStock) : ""
  );
  const [invalidField, setInvalidField] = useState<"name" | "unit" | "cost" | "stock" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingPayload, setPendingPayload] = useState<ValidatedItemPayload | null>(null);

  async function executeSave(payload: ValidatedItemPayload) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "item",
          store_id: storeId,
          ...payload,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.item) {
        const msg = json?.error?.message || "Could not save inventory item.";
        setError(msg);
        toast.error(msg);
        setPendingPayload(null);
        return;
      }
      toast.success(`Saved ${json.item.name} to inventory.`);
      if (Number(json.item.stock_qty) <= LOW_STOCK_THRESHOLD) {
        toast.warning(`Low stock warning: ${json.item.name} has ${json.item.stock_qty} pcs left.`);
      }
      setPendingPayload(null);
      onSaved(json.item as InventoryItemRecord);
    } catch {
      const msg = "Network error while saving item.";
      setError(msg);
      toast.error(msg);
      setPendingPayload(null);
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    const parsedUnit = Number(unitPrice);
    const parsedCost = Number(costPrice);
    const parsedStock = Number(stockQty);

    if (!trimmedName) {
      const msg = "Enter the item name.";
      setInvalidField("name");
      setError(msg);
      toast.error(msg);
      return;
    }
    if (!unitPrice.trim() || !Number.isFinite(parsedUnit) || parsedUnit <= 0) {
      const msg = "Retail price must be greater than 0.";
      setInvalidField("unit");
      setError(msg);
      toast.error(msg);
      return;
    }
    if (!costPrice.trim() || !Number.isFinite(parsedCost) || parsedCost <= 0) {
      const msg = "Wholesale cost must be greater than 0.";
      setInvalidField("cost");
      setError(msg);
      toast.error(msg);
      return;
    }
    if (!stockQty.trim() || !Number.isInteger(parsedStock) || parsedStock <= 0) {
      const msg = "Stock count must be a whole number of 1 or more.";
      setInvalidField("stock");
      setError(msg);
      toast.error(msg);
      return;
    }

    setInvalidField(null);
    const payload: ValidatedItemPayload = {
      name: trimmedName,
      unit_price: Math.round(parsedUnit * 100) / 100,
      cost_price: Math.round(parsedCost * 100) / 100,
      stock_qty: parsedStock,
    };

    if (isEditing) {
      setPendingPayload(payload);
      return;
    }
    void executeSave(payload);
  }

  const inputClass = (field: "name" | "unit" | "cost" | "stock", tabular = false) =>
    `min-h-12 w-full rounded-row border px-3 text-sm font-bold normal-case tracking-normal text-pencil focus:outline-none ${
      tabular ? "tabular-nums " : ""
    }${
      invalidField === field
        ? "border-2 border-margin bg-[#FFF2F2]"
        : "border-rule bg-sheet focus:border-ink"
    }`;

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4 px-5 py-5">
        {existingStock !== null && existingStock < 0 && (
          <div className="flex items-center gap-2 rounded-row border border-margin/40 bg-[#FFF5F5] px-3 py-2 text-xs font-bold text-margin">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Current recorded stock is negative ({existingStock} pcs). Enter restocked quantity (&ge; 1).</span>
          </div>
        )}
        {existingStock !== null && existingStock >= 0 && existingStock <= LOW_STOCK_THRESHOLD && (
          <div className="flex items-center gap-2 rounded-row border border-marker bg-[#FFFBEB] px-3 py-2 text-xs font-bold text-[#744210]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
            <span>Current stock is near depletion ({existingStock} pcs).</span>
          </div>
        )}

        <label className="grid gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Item name
          <input
            type="text"
            required
            maxLength={120}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (invalidField === "name") setInvalidField(null);
            }}
            placeholder="e.g., Lucky Me Pancit Canton"
            className={inputClass("name")}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-xs font-bold uppercase tracking-wider text-muted">
            Retail price (₱)
            <input
              type="number"
              required
              min="0.01"
              max="99999999.99"
              step="0.01"
              value={unitPrice}
              onChange={(e) => {
                setUnitPrice(e.target.value);
                if (invalidField === "unit") setInvalidField(null);
              }}
              placeholder="Enter price"
              className={inputClass("unit", true)}
            />
          </label>

          <label className="grid gap-1 text-xs font-bold uppercase tracking-wider text-muted">
            Wholesale cost (₱)
            <input
              type="number"
              required
              min="0.01"
              max="99999999.99"
              step="0.01"
              value={costPrice}
              onChange={(e) => {
                setCostPrice(e.target.value);
                if (invalidField === "cost") setInvalidField(null);
              }}
              placeholder="Enter cost"
              className={inputClass("cost", true)}
            />
          </label>
        </div>

        <label className="grid gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Current stock (pieces)
          <input
            type="number"
            required
            min="1"
            max="1000000"
            step="1"
            value={stockQty}
            onChange={(e) => {
              setStockQty(e.target.value);
              if (invalidField === "stock") setInvalidField(null);
            }}
            placeholder="Enter stock count"
            className={inputClass("stock", true)}
          />
        </label>

        {error && (
          <p className="rounded-row border border-margin/40 bg-[#FFF5F5] px-3 py-2 text-xs font-semibold text-margin" role="alert">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 rounded-row border border-rule bg-sheet px-4 text-sm font-bold text-pencil hover:bg-paper cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-12 rounded-row bg-ink px-5 text-sm font-bold text-sheet hover:bg-ink/90 disabled:opacity-60 cursor-pointer"
          >
            {saving ? "Saving..." : "Save to Inventory"}
          </button>
        </div>
      </form>

      <ConfirmActionModal
        isOpen={Boolean(pendingPayload)}
        title="Save Inventory Edit?"
        message={
          pendingPayload
            ? `Are you sure you want to save updates for "${pendingPayload.name}" (Retail ₱${pendingPayload.unit_price.toFixed(2)}, Cost ₱${pendingPayload.cost_price.toFixed(2)}, Stock ${pendingPayload.stock_qty} pcs)?`
            : ""
        }
        confirmLabel="Yes, Save Changes"
        variant={pendingPayload && pendingPayload.stock_qty <= LOW_STOCK_THRESHOLD ? "warning" : "default"}
        busy={saving}
        onCancel={() => setPendingPayload(null)}
        onConfirm={() => {
          if (pendingPayload) void executeSave(pendingPayload);
        }}
      />
    </>
  );
}
