"use client";

import { useEffect, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, PackagePlus, X } from "lucide-react";
import { useLockBodyScroll } from "@/hooks/useLockBodyScroll";
import { ConfirmActionModal, type ConfirmNoticeItem } from "@/components/shared/ConfirmActionModal";
import { LOW_STOCK_THRESHOLD } from "@/lib/ledger/inventory";
import { toast } from "@/lib/toast";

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
  confirmAfterSave?: boolean;
  initialFocusKey?: string | null;
  onClose: () => void;
  onConfirmAdd: (itemsToSave: BulkSaveItemPayload[]) => void;
}

const PAGE_SIZE = 4;

export function BulkAddInventoryModal({
  isOpen,
  items,
  busy,
  confirmAfterSave = false,
  initialFocusKey = null,
  onClose,
  onConfirmAdd,
}: BulkAddInventoryModalProps) {
  useLockBodyScroll(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, busy, onClose]);

  if (!isOpen || items.length === 0) return null;

  const formKey = `${items.map((i) => `${i.key}:${i.unit_price ?? ""}`).join("|")}#${initialFocusKey ?? ""}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pencil/50 p-4 overflow-hidden"
      onClick={() => {
        if (!busy) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-inv-title"
    >
      <div
        className="w-full max-w-2xl sm:max-w-3xl overflow-hidden rounded-sheet border border-rule bg-sheet shadow-paper-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-rule px-6 py-5">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-row border border-rule bg-paper text-ink">
              <PackagePlus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="bulk-inv-title" className="font-display text-xl font-extrabold text-pencil">
                Add All Scanned Items to Inventory ({items.length})
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Required before saving to ledger. Enter a positive retail price, wholesale cost, and stock count for every item.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close bulk inventory modal"
            className="flex min-h-12 min-w-12 items-center justify-center rounded-row text-muted hover:bg-paper hover:text-pencil disabled:opacity-50 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <BulkAddInventoryForm
          key={formKey}
          items={items}
          busy={busy}
          confirmAfterSave={confirmAfterSave}
          initialFocusKey={initialFocusKey}
          onClose={onClose}
          onConfirmAdd={onConfirmAdd}
        />
      </div>
    </div>
  );
}

type FieldError = { rowIdx: number; field: "unit_price" | "cost_price" | "stock_qty"; message: string };

function BulkAddInventoryForm({
  items,
  busy,
  confirmAfterSave,
  initialFocusKey,
  onClose,
  onConfirmAdd,
}: {
  items: BulkCandidateItem[];
  busy: boolean;
  confirmAfterSave: boolean;
  initialFocusKey: string | null;
  onClose: () => void;
  onConfirmAdd: (itemsToSave: BulkSaveItemPayload[]) => void;
}) {
  const [drafts, setDrafts] = useState(() =>
    items.map((item) => ({
      key: item.key,
      name: item.name,
      unit_price: item.unit_price != null && item.unit_price > 0 ? String(item.unit_price) : "",
      cost_price: "",
      stock_qty: "",
    }))
  );
  const initialIndex = initialFocusKey ? items.findIndex((i) => i.key === initialFocusKey) : 0;
  const [page, setPage] = useState(() => (initialIndex >= 0 ? Math.floor(initialIndex / PAGE_SIZE) + 1 : 1));
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const [pendingPayload, setPendingPayload] = useState<BulkSaveItemPayload[] | null>(null);

  const totalPages = Math.max(1, Math.ceil(drafts.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = drafts.slice(start, start + PAGE_SIZE);

  function updateRow(idx: number, field: "unit_price" | "cost_price" | "stock_qty", value: string) {
    setDrafts((prev) => prev.map((row, k) => (k === idx ? { ...row, [field]: value } : row)));
    if (fieldError && fieldError.rowIdx === idx && fieldError.field === field) {
      setFieldError(null);
    }
  }

  function validateAndReview() {
    const payload: BulkSaveItemPayload[] = [];
    for (let i = 0; i < drafts.length; i++) {
      const row = drafts[i];
      const retail = Number(row.unit_price);
      const cost = Number(row.cost_price);
      const stock = Number(row.stock_qty);

      if (!row.unit_price.trim() || !Number.isFinite(retail) || retail <= 0) {
        const msg = `${row.name}: Enter a retail price greater than 0.`;
        setFieldError({ rowIdx: i, field: "unit_price", message: msg });
        setPage(Math.floor(i / PAGE_SIZE) + 1);
        toast.error(msg);
        return;
      }
      if (!row.cost_price.trim() || !Number.isFinite(cost) || cost <= 0) {
        const msg = `${row.name}: Enter a wholesale cost greater than 0.`;
        setFieldError({ rowIdx: i, field: "cost_price", message: msg });
        setPage(Math.floor(i / PAGE_SIZE) + 1);
        toast.error(msg);
        return;
      }
      if (!row.stock_qty.trim() || !Number.isInteger(stock) || stock <= 0) {
        const msg = `${row.name}: Enter current stock (1 or more).`;
        setFieldError({ rowIdx: i, field: "stock_qty", message: msg });
        setPage(Math.floor(i / PAGE_SIZE) + 1);
        toast.error(msg);
        return;
      }

      payload.push({
        name: row.name,
        unit_price: Math.round(retail * 100) / 100,
        cost_price: Math.round(cost * 100) / 100,
        stock_qty: stock,
      });
    }

    setFieldError(null);
    setPendingPayload(payload);
  }

  const lowStockNotices: ConfirmNoticeItem[] = (pendingPayload ?? [])
    .filter((i) => i.stock_qty <= LOW_STOCK_THRESHOLD)
    .map((i) => ({
      id: i.name,
      text: `${i.name} starting stock is low`,
      badge: `${i.stock_qty} pcs`,
      tone: "warning" as const,
    }));

  const cellInputClass = (idx: number, field: "unit_price" | "cost_price" | "stock_qty") =>
    `h-11 rounded-row border px-2.5 text-right text-sm font-bold tabular-nums text-pencil focus:outline-none ${
      fieldError?.rowIdx === idx && fieldError.field === field
        ? "border-2 border-margin bg-[#FFF2F2]"
        : "border-rule bg-paper focus:border-ink focus:bg-sheet"
    }`;

  return (
    <>
      <div className="px-6 py-5 space-y-4">
        {fieldError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-row border border-margin/40 bg-[#FFF5F5] px-3.5 py-2.5 text-xs font-bold text-margin"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{fieldError.message}</span>
          </div>
        )}

        <div className="divide-y divide-rule rounded-row border border-rule bg-paper">
          <div className="grid grid-cols-12 gap-3 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted">
            <span className="col-span-5">Item</span>
            <span className="col-span-2 text-right">Retail (₱)</span>
            <span className="col-span-3 text-right">Cost (₱)</span>
            <span className="col-span-2 text-right">Stock</span>
          </div>
          {visible.map((row, localIdx) => {
            const idx = start + localIdx;
            return (
              <div key={row.key} className="grid grid-cols-12 items-center gap-3 bg-sheet px-4 py-3">
                <span className="col-span-5 truncate text-sm font-bold text-pencil">{row.name}</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="Price"
                  value={row.unit_price}
                  onChange={(e) => updateRow(idx, "unit_price", e.target.value)}
                  aria-label={`${row.name} retail price`}
                  className={`col-span-2 ${cellInputClass(idx, "unit_price")}`}
                />
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="Cost"
                  value={row.cost_price}
                  onChange={(e) => updateRow(idx, "cost_price", e.target.value)}
                  aria-label={`${row.name} wholesale cost`}
                  className={`col-span-3 ${cellInputClass(idx, "cost_price")}`}
                />
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="Qty"
                  value={row.stock_qty}
                  onChange={(e) => updateRow(idx, "stock_qty", e.target.value)}
                  aria-label={`${row.name} stock quantity`}
                  className={`col-span-2 ${cellInputClass(idx, "stock_qty")}`}
                />
              </div>
            );
          })}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-xs font-semibold text-muted">
            <span>
              Page {currentPage} of {totalPages} · {drafts.length} items total
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous items page"
                className="flex min-h-12 min-w-12 items-center justify-center rounded-row border border-rule bg-sheet text-pencil hover:bg-paper disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next items page"
                className="flex min-h-12 min-w-12 items-center justify-center rounded-row border border-rule bg-sheet text-pencil hover:bg-paper disabled:opacity-40 cursor-pointer"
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
            onClick={onClose}
            className="min-h-12 rounded-row border border-rule bg-sheet px-4 text-sm font-bold text-pencil hover:bg-paper cursor-pointer"
          >
            Back to Review
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={validateAndReview}
            className="min-h-12 rounded-row bg-ink px-6 text-sm font-bold text-sheet hover:bg-ink/90 disabled:opacity-60 cursor-pointer"
          >
            {busy
              ? "Saving..."
              : confirmAfterSave
              ? `Add All ${items.length} & Save Page`
              : `Save All ${items.length} to Inventory`}
          </button>
        </div>
      </div>

      <ConfirmActionModal
        isOpen={Boolean(pendingPayload)}
        title="Add Scanned Items to Inventory?"
        message={
          pendingPayload
            ? `Are you sure you want to save all ${pendingPayload.length} scanned ${
                pendingPayload.length === 1 ? "item" : "items"
              } to inventory${confirmAfterSave ? " and confirm this page" : ""}?`
            : ""
        }
        confirmLabel={confirmAfterSave ? "Yes, Add & Confirm Ledger" : "Yes, Add to Inventory"}
        variant={lowStockNotices.length > 0 ? "warning" : "default"}
        notices={lowStockNotices}
        busy={busy}
        onCancel={() => setPendingPayload(null)}
        onConfirm={() => {
          if (!pendingPayload) return;
          const itemsToSave = pendingPayload;
          setPendingPayload(null);
          onConfirmAdd(itemsToSave);
        }}
      />
    </>
  );
}
