"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, AlertTriangle, ChevronLeft, ChevronRight, Package, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { InventoryItemModal, type InventoryItemRecord } from "./InventoryItemModal";
import { ConfirmActionModal } from "@/components/shared/ConfirmActionModal";
import { getStockSeverity, LOW_STOCK_THRESHOLD } from "@/lib/ledger/inventory";
import { toast } from "@/lib/toast";

function formatPeso(amount: number): string {
  return `₱${Number(amount).toFixed(2)}`;
}

interface InventoryManagerProps {
  storeId: string;
  initialItems: InventoryItemRecord[];
}

const PAGE_SIZE = 12;

export function InventoryManager({ storeId, initialItems }: InventoryManagerProps) {
  const router = useRouter();
  const [items, setItems] = useState<InventoryItemRecord[]>(initialItems);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItemRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InventoryItemRecord | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.name.toLowerCase().includes(q));
  }, [items, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const lowStockCount = items.filter((i) => i.stock_qty >= 0 && i.stock_qty <= LOW_STOCK_THRESHOLD).length;
  const negativeStockCount = items.filter((i) => i.stock_qty < 0).length;

  function openNewModal() {
    setEditingItem(null);
    setModalOpen(true);
  }

  function openEditModal(item: InventoryItemRecord) {
    setEditingItem(item);
    setModalOpen(true);
  }

  function handleSaved(saved: InventoryItemRecord) {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.normalized_name === saved.normalized_name);
      const next = idx >= 0 ? prev.map((i, k) => (k === idx ? saved : i)) : [...prev, saved];
      return next.sort((a, b) => a.normalized_name.localeCompare(b.normalized_name));
    });
    setModalOpen(false);
    setEditingItem(null);
    setStatusMessage(`Saved ${saved.name} to inventory.`);
    router.refresh();
  }

  async function executeDelete(item: InventoryItemRecord) {
    setDeletingId(item.normalized_name);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/catalog?normalized_name=${encodeURIComponent(item.normalized_name)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const msg = `Could not remove ${item.name}.`;
        setStatusMessage(msg);
        toast.error(msg);
        return;
      }
      setItems((prev) => prev.filter((i) => i.normalized_name !== item.normalized_name));
      const msg = `Removed ${item.name} from inventory.`;
      setStatusMessage(msg);
      toast.success(msg);
      setDeleteTarget(null);
      router.refresh();
    } catch {
      const msg = `Network error removing ${item.name}.`;
      setStatusMessage(msg);
      toast.error(msg);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 rounded-sheet border border-rule bg-sheet p-4 shadow-paper sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search products in inventory..."
            aria-label="Search products in inventory"
            className="min-h-12 w-full rounded-row border border-rule bg-paper pl-9 pr-3 text-sm text-pencil placeholder:text-muted focus:border-ink focus:bg-sheet focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {negativeStockCount > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-row border border-margin/40 bg-[#FFF5F5] px-3 py-2 text-xs font-bold text-margin">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{negativeStockCount} negative stock</span>
            </div>
          )}
          {lowStockCount > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-row border border-marker bg-[#FFFBEB] px-3 py-2 text-xs font-bold text-[#744210]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
              <span>{lowStockCount} low stock (&le;{LOW_STOCK_THRESHOLD})</span>
            </div>
          )}
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex min-h-12 items-center gap-2 rounded-row bg-ink px-4 text-sm font-bold text-sheet hover:bg-ink/90 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Item</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <p className="rounded-row border border-paid/30 bg-paid/10 px-4 py-2.5 text-sm font-semibold text-paid" role="status">
          {statusMessage}
        </p>
      )}

      <div className="overflow-hidden rounded-sheet border border-rule bg-sheet shadow-paper">
        {visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <Package className="h-8 w-8 text-muted" aria-hidden="true" />
            <p className="font-display text-base font-bold text-pencil">
              {items.length === 0 ? "No products in inventory yet" : "No matching products"}
            </p>
            <p className="max-w-sm text-sm text-muted">
              {items.length === 0
                ? "Add retail prices, wholesale costs, and stock counts so Pamalengke restock lists calculate margins automatically."
                : "Try another item name or add this product."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-rule bg-paper text-[11px] font-bold uppercase tracking-wider text-muted">
                  <th className="px-4 py-3">Item</th>
                  <th className="px-3 py-3 text-right">Retail</th>
                  <th className="px-3 py-3 text-right">Cost</th>
                  <th className="px-3 py-3 text-right">Margin</th>
                  <th className="px-3 py-3 text-right">Stock</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {visible.map((item) => {
                  const margin = Number(item.unit_price) - Number(item.cost_price);
                  const severity = getStockSeverity(Number(item.stock_qty));
                  return (
                    <tr key={item.normalized_name} className="hover:bg-paper/60">
                      <td className="px-4 py-3 font-semibold text-pencil">{item.name}</td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-pencil">
                        {formatPeso(item.unit_price)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted">
                        {formatPeso(item.cost_price)}
                      </td>
                      <td className={`px-3 py-3 text-right font-bold tabular-nums ${margin >= 0 ? "text-paid" : "text-margin"}`}>
                        {formatPeso(margin)}
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums">
                        {severity === "negative" ? (
                          <span className="inline-flex items-center gap-1 rounded-row border border-margin/40 bg-[#FFF5F5] px-2 py-0.5 text-margin">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{item.stock_qty} pcs</span>
                          </span>
                        ) : severity === "low" ? (
                          <span className="inline-flex items-center gap-1 rounded-row border border-marker bg-marker/40 px-2 py-0.5 text-[#744210]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#B45309]" aria-hidden="true" />
                            <span>{item.stock_qty} pcs</span>
                          </span>
                        ) : (
                          <span className="text-pencil">{item.stock_qty} pcs</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            aria-label={`Edit ${item.name}`}
                            className="flex min-h-12 min-w-12 items-center justify-center rounded-row text-ink hover:bg-paper cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === item.normalized_name}
                            onClick={() => setDeleteTarget(item)}
                            aria-label={`Delete ${item.name}`}
                            className="flex min-h-12 min-w-12 items-center justify-center rounded-row text-margin hover:bg-[#FFF5F5] disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-rule px-4 py-2.5 text-xs font-semibold text-muted">
            <span>
              Page {currentPage} of {totalPages} · {filtered.length} items
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous inventory page"
                className="flex min-h-12 min-w-12 items-center justify-center rounded-row border border-rule bg-sheet text-pencil hover:bg-paper disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next inventory page"
                className="flex min-h-12 min-w-12 items-center justify-center rounded-row border border-rule bg-sheet text-pencil hover:bg-paper disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      <InventoryItemModal
        isOpen={modalOpen}
        storeId={storeId}
        initialItem={editingItem}
        title={editingItem ? `Edit ${editingItem.name}` : "Add Inventory Item"}
        onClose={() => {
          setModalOpen(false);
          setEditingItem(null);
        }}
        onSaved={handleSaved}
      />

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Inventory Item?"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}" (${deleteTarget.stock_qty} pcs) from your store inventory?`
            : ""
        }
        confirmLabel="Yes, Delete"
        variant="danger"
        busy={Boolean(deleteTarget && deletingId === deleteTarget.normalized_name)}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void executeDelete(deleteTarget);
        }}
      />
    </section>
  );
}
