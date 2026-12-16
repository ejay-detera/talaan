"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, PackagePlus, X } from "lucide-react";
import { useLockBodyScroll } from "@/hooks/useLockBodyScroll";

export interface BulkCandidateItem {
  key: string;
  name: string;
  unit_price: number | null;
}

export interface BulkSaveItemPayload {
  name: string;
  unit_price: number;
  cost_price: number;
  stock_qty: number;
}

interface BulkAddInventoryModalProps {
  isOpen: boolean;
  items: BulkCandidateItem[];
  busy: boolean;
  onClose: () => void;
  onSkip: () => void;
  onConfirmAdd: (itemsToSave: BulkSaveItemPayload[]) => void;
}

const PAGE_SIZE = 4;

export function BulkAddInventoryModal({
  isOpen,
  items,
  busy,
  onClose,
  onSkip,
  onConfirmAdd,
}: BulkAddInventoryModalProps) {
  useLockBodyScroll(isOpen);

  if (!isOpen || items.length === 0) return null;

  const formKey = items.map((i) => `${i.key}:${i.unit_price ?? ""}`).join("|");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pencil/45 p-4 overflow-hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-inv-title"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-sheet border border-rule bg-sheet shadow-paper-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-rule px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-row border border-rule bg-paper text-ink">
              <PackagePlus className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="bulk-inv-title" className="font-display text-lg font-extrabold text-pencil">
                Do you want to add {items.length} {items.length === 1 ? "item" : "items"} to your inventory?
              </h2>
              <p className="text-xs text-sage mt-0.5">
                These scanned items are not in your store inventory yet. Set cost and stock now or skip.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk inventory modal"
            className="flex min-h-12 min-w-12 items-center justify-center rounded-row text-sage hover:bg-paper hover:text-pencil cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <BulkAddInventoryForm
          key={formKey}
          items={items}
          busy={busy}
          onSkip={onSkip}
          onConfirmAdd={onConfirmAdd}
        />
      </div>
    </div>
  );
}

function BulkAddInventoryForm({
  items,
  busy,
  onSkip,
  onConfirmAdd,
}: {
  items: BulkCandidateItem[];
  busy: boolean;
  onSkip: () => void;
  onConfirmAdd: (itemsToSave: BulkSaveItemPayload[]) => void;
}) {
  const [drafts, setDrafts] = useState(() =>
    items.map((item) => ({
      key: item.key,
      name: item.name,
      unit_price: item.unit_price != null && item.unit_price >= 0 ? String(item.unit_price) : "0",
      cost_price: "0",
      stock_qty: "0",
    }))
  );
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(drafts.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = drafts.slice(start, start + PAGE_SIZE);

  function updateRow(idx: number, field: "unit_price" | "cost_price" | "stock_qty", value: string) {
    setDrafts((prev) => prev.map((row, k) => (k === idx ? { ...row, [field]: value } : row)));
  }

  function handleSave() {
    const payload: BulkSaveItemPayload[] = drafts.map((row) => ({
      name: row.name,
      unit_price: Math.max(0, Math.round((Number(row.unit_price) || 0) * 100) / 100),
      cost_price: Math.max(0, Math.round((Number(row.cost_price) || 0) * 100) / 100),
      stock_qty: Math.max(0, Math.floor(Number(row.stock_qty) || 0)),
    }));
    onConfirmAdd(payload);
  }

  return (
    <div className="px-5 py-4 space-y-3">
      <div className="divide-y divide-rule rounded-row border border-rule bg-paper">
        <div className="grid grid-cols-12 gap-2 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-sage">
          <span className="col-span-5">Item</span>
          <span className="col-span-2 text-right">Retail</span>
          <span className="col-span-3 text-right">Cost</span>
          <span className="col-span-2 text-right">Stock</span>
        </div>
        {visible.map((row, localIdx) => {
          const idx = start + localIdx;
          return (
            <div key={row.key} className="grid grid-cols-12 items-center gap-2 bg-sheet px-3 py-2">
              <span className="col-span-5 truncate text-xs font-bold text-pencil">{row.name}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={row.unit_price}
                onChange={(e) => updateRow(idx, "unit_price", e.target.value)}
                aria-label={`${row.name} retail price`}
                className="col-span-2 h-9 rounded-row border border-rule bg-paper px-1.5 text-right text-xs font-semibold tabular-nums text-pencil"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                value={row.cost_price}
                onChange={(e) => updateRow(idx, "cost_price", e.target.value)}
                aria-label={`${row.name} wholesale cost`}
                className="col-span-3 h-9 rounded-row border border-rule bg-paper px-1.5 text-right text-xs font-semibold tabular-nums text-pencil"
              />
              <input
                type="number"
                min="0"
                step="1"
                value={row.stock_qty}
                onChange={(e) => updateRow(idx, "stock_qty", e.target.value)}
                aria-label={`${row.name} stock quantity`}
                className="col-span-2 h-9 rounded-row border border-rule bg-paper px-1.5 text-right text-xs font-semibold tabular-nums text-pencil"
              />
            </div>
          );
        })}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs font-semibold text-sage">
          <span>
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous items page"
              className="flex min-h-10 min-w-10 items-center justify-center rounded-row border border-rule bg-sheet text-pencil disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next items page"
              className="flex min-h-10 min-w-10 items-center justify-center rounded-row border border-rule bg-sheet text-pencil disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={onSkip}
          className="min-h-12 rounded-row border border-rule bg-sheet px-4 text-sm font-bold text-pencil hover:bg-paper cursor-pointer"
        >
          No, Just Save Page
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleSave}
          className="min-h-12 rounded-row bg-ink px-5 text-sm font-bold text-sheet hover:bg-ink-hover disabled:opacity-60 cursor-pointer"
        >
          {busy ? "Saving..." : `Yes, Add & Save Page`}
        </button>
      </div>
    </div>
  );
}
