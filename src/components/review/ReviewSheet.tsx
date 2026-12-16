"use client";

import React, { useState } from "react";
import { useConfirmLedgerPage } from "@/hooks/useConfirmLedgerPage";
import { Plus, CheckCircle2, AlertTriangle, PackagePlus } from "lucide-react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { NotebookStrip } from "./NotebookStrip";
import { ExcelReviewRow, isValidEditableEmail, isValidEditablePhone } from "./ExcelReviewRow";
import { TwoPlyProofBar } from "./TwoPlyProofBar";
import { BulkAddInventoryModal, type BulkSaveItemPayload } from "./BulkAddInventoryModal";
import { ConfirmActionModal, type ConfirmNoticeItem } from "@/components/shared/ConfirmActionModal";
import { LOW_STOCK_THRESHOLD, projectPageStockImpact } from "@/lib/ledger/inventory";
import { toast } from "@/lib/toast";
import { useReviewDraft } from "@/hooks/useReviewDraft";
import { computePageTotals, checkRowDiscrepancy, toCentavos, toPesos } from "@/lib/ledger/math";
import { normalizeItemName } from "@/lib/ledger/margin";
import type { ReviewEntry, ReviewCustomerCandidate } from "@/types/ledger";

interface CatalogEntry {
  name?: string;
  normalized_name: string;
  unit_price: number;
  cost_price?: number;
  stock_qty?: number;
}

interface ReviewSheetProps {
  page: {
    id: string;
    store_id: string;
    page_date: string | null;
    written_total: number | null;
    status: string;
    model: string;
  };
  initialEntries: ReviewEntry[];
  customerCandidates: ReviewCustomerCandidate[];
  catalog: CatalogEntry[];
  imageUrl?: string | null;
}

/**
 * ReviewSheet
 *
 * Implements the interactive spreadsheet review ledger interface.
 * Features a live formula bar, Excel coordinate columns (A-G),
 * auto-recalculating cells, mandatory inventory mapping, stock projection alerts, and atomic ledger commit.
 */
export function ReviewSheet({
  page,
  initialEntries,
  customerCandidates,
  catalog,
  imageUrl,
}: ReviewSheetProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [catalogItems, setCatalogItems] = useState<CatalogEntry[]>(catalog);
  const [bulkModalState, setBulkModalState] = useState<{
    open: boolean;
    confirmAfterSave: boolean;
    focusKey: string | null;
  }>({ open: false, confirmAfterSave: false, focusKey: null });
  const [bulkSaving, setBulkSaving] = useState(false);
  const [deleteRowIdx, setDeleteRowIdx] = useState<number | null>(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [tableBodyRef] = useAutoAnimate<HTMLTableSectionElement>();

  const {
    entries,
    writtenTotal,
    updateEntries,
    clearDraft,
  } = useReviewDraft(page.id, initialEntries, page.written_total);

  // Compute live deterministic totals and stock impact
  const totals = computePageTotals(entries, writtenTotal ?? undefined);
  const prices = new Map(catalogItems.map((item) => [item.normalized_name, item.unit_price]));
  const stockImpact = projectPageStockImpact(entries, catalogItems);

  const missingInventoryForConfirm = entries.reduce<
    Array<{ key: string; name: string; unit_price: number | null }>
  >((acc, entry) => {
    if (entry.entry_type === "payment") return acc;
    const trimmed = entry.item.trim();
    if (!trimmed) return acc;
    const key = normalizeItemName(trimmed);
    if (prices.has(key) || acc.some((item) => item.key === key)) return acc;
    const derivedPrice =
      entry.unit_price ??
      (entry.quantity && entry.quantity > 0
        ? Number((entry.amount / entry.quantity).toFixed(2))
        : entry.amount > 0
          ? Number(entry.amount.toFixed(2))
          : null);
    acc.push({ key, name: trimmed, unit_price: derivedPrice });
    return acc;
  }, []);

  const missingContactCustomers = Array.from(
    entries
      .reduce<Map<string, { name: string; hasPhone: boolean; hasEmail: boolean }>>((map, entry) => {
        if (entry.entry_type === "cash_sale") return map;
        const name = (entry.customer_name || entry.extracted_customer_name || "").trim();
        if (!name) return map;
        const groupKey = entry.customer_id ?? name.toLowerCase();
        const prev = map.get(groupKey) ?? { name, hasPhone: false, hasEmail: false };
        map.set(groupKey, {
          name: prev.name,
          hasPhone: prev.hasPhone || Boolean(entry.customer_phone?.trim()),
          hasEmail: prev.hasEmail || Boolean(entry.customer_email?.trim()),
        });
        return map;
      }, new Map())
      .values()
  )
    .filter((cust) => !cust.hasPhone || !cust.hasEmail)
    .map((cust) => ({
      name: cust.name,
      missingPhone: !cust.hasPhone,
      missingEmail: !cust.hasEmail,
    }));

  const projected = new Map(
    customerCandidates.map((candidate) => [candidate.id, toCentavos(candidate.current_balance ?? 0)])
  );
  const customerNames = new Map(
    customerCandidates.map((candidate) => [candidate.name.trim().toLowerCase(), candidate.id])
  );
  const previousBalances = entries.map((entry) => {
    if (entry.entry_type === "cash_sale") return undefined;
    const id =
      entry.customer_id ??
      customerNames.get((entry.extracted_customer_name || entry.customer_name).trim().toLowerCase());
    if (!id) return undefined;
    const before = projected.get(id) ?? 0;
    projected.set(
      id,
      entry.entry_type === "credit"
        ? before + toCentavos(entry.amount)
        : Math.max(0, before - toCentavos(entry.amount))
    );
    return toPesos(before);
  });

  // Check validation conditions
  const hasUnresolvedMismatch = entries.some(
    (e) => checkRowDiscrepancy(e.quantity ?? undefined, e.unit_price ?? undefined, e.amount) && !e.accept_written
  );
  const hasMissingCustomer = entries.some(
    (e) =>
      (e.entry_type === "credit" || e.entry_type === "payment") &&
      !e.customer_id &&
      !e.extracted_customer_name?.trim()
  );
  const hasMissingItem = entries.some((e) => !e.item.trim());
  const hasZeroAmount = entries.some((e) => !Number.isFinite(e.amount) || e.amount <= 0);
  const hasNoEntries = entries.length === 0;

  let disabledReason: string | null = null;
  if (hasNoEntries) disabledReason = "At least one transaction row is required.";
  else if (hasMissingItem) disabledReason = "Enter an item description for every row.";
  else if (hasZeroAmount) disabledReason = "Every row amount must be greater than ₱0.00.";
  else if (hasUnresolvedMismatch) disabledReason = "Choose 'Use Computed' or 'Keep Written' for each math mismatch.";
  else if (hasMissingCustomer) disabledReason = "Select or enter a customer for each Credit or Payment row.";

  const isConfirmDisabled =
    hasNoEntries || hasMissingItem || hasZeroAmount || hasUnresolvedMismatch || hasMissingCustomer;

  // Active entry formula derivation
  const activeEntry = entries[selectedIdx] ?? entries[0];
  const activeRowCoordinate = selectedIdx >= 0 ? `F${selectedIdx + 2}` : "F2";

  let formulaText = "= ₱0.00";
  let activeAmount = 0;
  if (activeEntry) {
    activeAmount = activeEntry.amount;
    if (activeEntry.entry_type === "payment") {
      formulaText = `= -₱${Number(activeEntry.amount).toFixed(2)} (payment deduction)`;
    } else if (activeEntry.quantity && activeEntry.unit_price) {
      formulaText = `= D${selectedIdx + 2} * E${selectedIdx + 2} (= ${activeEntry.quantity} × ₱${Number(activeEntry.unit_price).toFixed(2)})`;
    } else {
      formulaText = `= ₱${Number(activeEntry.amount).toFixed(2)}`;
    }
  }

  // Format page date tab
  let formattedDate = page.page_date || "Recent Page";
  if (page.page_date) {
    try {
      const parts = page.page_date.split("-");
      if (parts.length === 3) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        formattedDate = new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }).format(d);
      }
    } catch {
      formattedDate = page.page_date;
    }
  }

  const { confirm, submitting } = useConfirmLedgerPage(page.id, clearDraft);

  function openBulkInventory(confirmAfterSave: boolean, focusKey: string | null = null) {
    setBulkModalState({ open: true, confirmAfterSave, focusKey });
  }

  async function handleBulkSave(itemsToSave: BulkSaveItemPayload[]) {
    setBulkSaving(true);
    const shouldConfirmAfter = bulkModalState.confirmAfterSave;
    try {
      const res = await fetch("/api/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "items",
          store_id: page.store_id,
          items: itemsToSave,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(json?.items)) {
        toast.error(json?.error?.message || "Could not add items to inventory.");
        return;
      }

      const saved = json.items as CatalogEntry[];
      const mergedMap = new Map(catalogItems.map((i) => [i.normalized_name, i]));
      for (const item of saved) mergedMap.set(item.normalized_name, item);
      const nextCatalog = Array.from(mergedMap.values());
      setCatalogItems(nextCatalog);

      toast.success(
        `Added ${saved.length} ${saved.length === 1 ? "item" : "items"} to inventory.`
      );
      const lowSaved = saved.filter((i) => Number(i.stock_qty ?? 0) <= LOW_STOCK_THRESHOLD);
      if (lowSaved.length > 0) {
        toast.warning(
          `Low stock warning: ${lowSaved.map((i) => `${i.name ?? i.normalized_name} (${i.stock_qty} pcs)`).join(", ")}`
        );
      }

      setBulkModalState({ open: false, confirmAfterSave: false, focusKey: null });

      if (shouldConfirmAfter) {
        const nextImpact = projectPageStockImpact(entries, nextCatalog);
        if (nextImpact.negative.length > 0 || nextImpact.low.length > 0 || missingContactCustomers.length > 0) {
          setConfirmModalOpen(true);
        } else {
          await confirm(entries, writtenTotal);
        }
      }
    } catch {
      toast.error("Network error while adding items to inventory.");
    } finally {
      setBulkSaving(false);
    }
  }

  function findFirstInvalidContact() {
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.entry_type === "cash_sale") continue;
      const name = (e.customer_name || e.extracted_customer_name || `Row ${i + 2}`).trim();
      if (!isValidEditablePhone(e.customer_phone)) {
        return {
          index: i,
          message: `Row ${i + 2} (${name}): Phone "${e.customer_phone?.trim()}" must be an 11-digit PH mobile (09XXXXXXXXX).`,
        };
      }
      if (!isValidEditableEmail(e.customer_email)) {
        return {
          index: i,
          message: `Row ${i + 2} (${name}): "${e.customer_email?.trim()}" is not a valid email address.`,
        };
      }
    }
    return null;
  }

  function handleAddRow() {
    updateEntries((prev) => [
      ...prev,
      {
        customer_name: "",
        item: "",
        quantity: 1,
        unit_price: null,
        amount: 0,
        entry_type: "credit",
        confidence: 1.0,
        needs_review: false,
        line_discrepancy: false,
      },
    ]);
    setSelectedIdx(entries.length);
  }

  const confirmNotices: ConfirmNoticeItem[] = [
    ...stockImpact.negative.map((item) => ({
      id: `neg-${item.normalized_name}`,
      text: `${item.name} will go negative after saving`,
      badge: `${item.nextStock} pcs`,
      tone: "danger" as const,
    })),
    ...stockImpact.low.map((item) => ({
      id: `low-${item.normalized_name}`,
      text: `${item.name} is near depletion after saving`,
      badge: `${item.nextStock} pcs left`,
      tone: "warning" as const,
    })),
    ...missingContactCustomers.map((cust) => ({
      id: `contact-${cust.name}`,
      text: `${cust.name} has no contact saved`,
      badge: [cust.missingEmail ? "No email" : null, cust.missingPhone ? "No SMS" : null]
        .filter(Boolean)
        .join(" / "),
      tone: "warning" as const,
    })),
  ];

  const confirmVariant =
    stockImpact.negative.length > 0
      ? "danger"
      : stockImpact.low.length > 0 || missingContactCustomers.length > 0
      ? "warning"
      : "default";

  const deleteRowEntry = deleteRowIdx !== null ? entries[deleteRowIdx] : null;

  return (
    <div className="relative space-y-4 w-full max-w-full min-w-0">
      {/* Collapsible Notebook Preview Strip */}
      <NotebookStrip imageUrl={imageUrl} />

      {missingInventoryForConfirm.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-row border border-marker bg-[#FFFBEB] px-4 py-3 shadow-paper"
        >
          <div className="flex items-start gap-2.5">
            <PackagePlus className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
            <div className="text-xs">
              <p className="font-bold text-pencil">
                {missingInventoryForConfirm.length === 1
                  ? `"${missingInventoryForConfirm[0].name}" must be added to inventory before saving.`
                  : `${missingInventoryForConfirm.length} scanned items must be added to inventory before saving.`}
              </p>
              <p className="text-muted">
                Set retail price, wholesale cost, and stock count for all missing items so stock deductions &amp; margins stay accurate.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openBulkInventory(false, missingInventoryForConfirm[0]?.key ?? null)}
            className="min-h-12 rounded-row bg-ink px-4 text-xs font-bold text-sheet hover:bg-ink/90 cursor-pointer"
          >
            Manage &amp; Add All ({missingInventoryForConfirm.length})
          </button>
        </div>
      )}

      {/* Spreadsheet Review Container */}
      <div className="relative rounded-sheet border border-rule bg-sheet shadow-paper overflow-hidden select-none w-full max-w-full min-w-0">
        {/* Authoritative Red Margin Line drawn down sheet */}
        <div className="margin-draw absolute left-0 top-0 bottom-0 w-[3px] bg-margin z-10 pointer-events-none" />
        {/* Formula Bar */}
        <div className="border-b border-rule bg-paper/30 flex items-stretch divide-x divide-rule w-full max-w-full min-w-0">
          <div className="w-12 sm:w-16 h-10 flex items-center justify-center font-sans font-bold text-xs sm:text-sm text-pencil bg-sheet flex-shrink-0">
            {activeRowCoordinate}
          </div>
          <div className="w-8 sm:w-10 h-10 flex items-center justify-center text-xs sm:text-sm font-serif italic text-muted flex-shrink-0 select-none">
            fx
          </div>
          <div className="flex-1 min-w-0 h-10 px-2 sm:px-3 flex items-center font-sans text-xs sm:text-sm text-pencil truncate">
            {formulaText}
          </div>
          <div className="px-2.5 sm:px-4 h-10 flex items-center font-sans font-bold text-xs sm:text-sm text-pencil tabular-nums bg-sheet/80 flex-shrink-0">
            {activeEntry?.entry_type === "payment" ? "-" : ""}₱{activeAmount.toFixed(2)}
          </div>
        </div>

        {/* Mobile Swipe Hint */}
        <div className="sm:hidden px-3 py-1.5 bg-paper/70 border-b border-rule flex items-center justify-between text-[11px] text-muted font-sans font-medium">
          <span>Swipe table horizontally to see all columns</span>
          <span className="font-bold text-ink">A &rarr; G</span>
        </div>

        {/* Scrollable Spreadsheet Table Grid */}
        <div className="overflow-x-auto w-full max-w-full min-w-0 touch-pan-x scrollbar-thin">
          <table className="w-full text-left border-collapse min-w-[760px] text-xs sm:text-sm font-sans">
            <thead>
              <tr className="bg-paper/50 border-b border-rule text-xs text-muted text-center font-semibold">
                <th scope="col" className="w-12 py-1.5 border-r border-rule bg-paper/80 font-normal" />
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal">A</th>
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal">B</th>
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal">C</th>
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal">D</th>
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal">E</th>
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal bg-[#E2E8D5] text-pencil font-bold">
                  F
                </th>
                <th scope="col" className="py-1.5 px-3 font-normal">G</th>
              </tr>

              <tr className="bg-sheet border-b border-rule font-bold text-xs text-pencil">
                <th scope="row" className="w-12 py-2.5 text-center border-r border-rule bg-paper/60 text-muted font-semibold">
                  1
                </th>
                <th scope="col" className="py-2.5 px-3 border-r border-rule">Customer</th>
                <th scope="col" className="py-2.5 px-3 border-r border-rule">Type</th>
                <th scope="col" className="py-2.5 px-3 border-r border-rule">Item</th>
                <th scope="col" className="py-2.5 px-3 border-r border-rule text-right">Qty</th>
                <th scope="col" className="py-2.5 px-3 border-r border-rule text-right">Price</th>
                <th scope="col" className="py-2.5 px-3 border-r border-rule text-right bg-paper/20">
                  Amount
                </th>
                <th scope="col" className="py-2.5 px-3">Status</th>
              </tr>
            </thead>

            <tbody ref={tableBodyRef} className="divide-y divide-rule/60 bg-sheet">
              {entries.map((entry, idx) => {
                const itemKey = normalizeItemName(entry.item.trim());
                const isUncatalogued =
                  entry.entry_type !== "payment" &&
                  Boolean(entry.item.trim()) &&
                  !prices.has(itemKey);
                const rowStockImpact =
                  entry.entry_type === "credit" || entry.entry_type === "cash_sale"
                    ? stockImpact.byNormalizedName.get(itemKey)
                    : undefined;
                return (
                  <ExcelReviewRow
                    key={entry.id || `row-${idx}`}
                    index={idx}
                    entry={entry}
                    isSelected={selectedIdx === idx}
                    customerCandidates={customerCandidates}
                    precedingBalance={previousBalances[idx]}
                    catalogPrice={prices.get(itemKey)}
                    stockImpact={rowStockImpact}
                    isUncatalogued={isUncatalogued}
                    onSuggestCatalog={() => openBulkInventory(false, itemKey)}
                    onSelect={() => setSelectedIdx(idx)}
                    onUpdate={(updated) => {
                      updateEntries((prev) =>
                        prev.map((item, i) => (i === idx ? updated : item))
                      );
                    }}
                    onRemove={() => setDeleteRowIdx(idx)}
                  />
                );
              })}

              {/* Row N+2: Written total in notebook */}
              <tr className="bg-sheet border-t-2 border-rule">
                <td className="w-12 py-2.5 text-center border-r border-rule bg-paper/60 text-xs font-semibold text-muted">
                  {entries.length + 2}
                </td>
                <td colSpan={5} className="py-2.5 px-4 border-r border-rule text-right font-medium text-muted text-xs sm:text-sm">
                  Written total in notebook
                </td>
                <td className="py-2.5 px-3 border-r border-rule text-right font-bold text-pencil tabular-nums bg-paper/10">
                  {writtenTotal !== null && writtenTotal !== undefined
                    ? `₱${Number(writtenTotal).toFixed(2)}`
                    : "—"}
                </td>
                <td className="py-2.5 px-3" />
              </tr>

              {/* Row N+3: Computed by code */}
              <tr className="bg-paper/20 border-b border-rule">
                <td className="w-12 py-2.5 text-center border-r border-rule bg-paper/60 text-xs font-semibold text-muted">
                  {entries.length + 3}
                </td>
                <td colSpan={5} className="py-2.5 px-4 border-r border-rule text-right font-bold text-pencil text-xs sm:text-sm">
                  Computed by code
                </td>
                <td className="py-2.5 px-3 border-r border-rule text-right font-black text-pencil tabular-nums bg-sheet">
                  ₱{Number(totals.computedTotal).toFixed(2)}
                </td>
                <td className="py-2.5 px-3">
                  {!totals.hasPageDiscrepancy ? (
                    <span className="text-paid font-bold text-xs flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Match</span>
                    </span>
                  ) : (
                    <span className="text-margin font-bold text-xs flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Mismatch</span>
                    </span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Spreadsheet Sheet Tab Bar & Add Row Button */}
        <div className="border-t border-rule bg-paper/50 flex flex-wrap items-center justify-between gap-1.5 p-1 sm:p-0">
          <div className="flex items-center min-w-0">
            <div className="px-3 sm:px-4 py-2 bg-sheet border-r border-rule border-b-2 border-b-ink font-bold text-xs sm:text-sm text-pencil shadow-sm truncate max-w-[140px] sm:max-w-none">
              {formattedDate}
            </div>

            <button
              type="button"
              onClick={handleAddRow}
              className="px-3 sm:px-3.5 py-2 min-h-[44px] text-xs font-bold text-ink hover:bg-paper/80 flex items-center gap-1.5 transition-colors cursor-pointer border-r border-rule flex-shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Insert Row</span>
            </button>
          </div>

          <div className="px-3 sm:px-4 py-2 text-xs text-muted font-sans font-medium whitespace-nowrap">
            {entries.length} {entries.length === 1 ? "row" : "rows"} &bull; Total: ₱
            {totals.computedTotal.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Sticky Bottom Two-Ply Proof Bar */}
      <TwoPlyProofBar
        writtenTotal={writtenTotal}
        computedTotal={totals.computedTotal}
        hasPageDiscrepancy={totals.hasPageDiscrepancy}
        discrepancyDiff={totals.discrepancyDiff}
        missingContactsCount={missingContactCustomers.length}
        missingInventoryCount={missingInventoryForConfirm.length}
        lowStockAlerts={stockImpact.low}
        negativeStockAlerts={stockImpact.negative}
        isConfirmDisabled={isConfirmDisabled}
        isSubmitting={submitting || bulkSaving}
        disabledReason={disabledReason}
        onConfirm={() => {
          if (isConfirmDisabled || submitting || bulkSaving) return;
          const invalidContact = findFirstInvalidContact();
          if (invalidContact) {
            toast.error(invalidContact.message);
            setSelectedIdx(invalidContact.index);
            const rowEl = document.querySelector(`[data-row-index="${invalidContact.index}"]`);
            rowEl?.scrollIntoView({ behavior: "smooth", block: "center" });
            return;
          }
          if (missingInventoryForConfirm.length > 0) {
            toast.warning(
              `Add ${missingInventoryForConfirm.length} scanned ${
                missingInventoryForConfirm.length === 1 ? "item" : "items"
              } to inventory before confirming.`
            );
            openBulkInventory(true, missingInventoryForConfirm[0]?.key ?? null);
            return;
          }
          setConfirmModalOpen(true);
        }}
      />

      <BulkAddInventoryModal
        isOpen={bulkModalState.open}
        items={missingInventoryForConfirm}
        busy={submitting || bulkSaving}
        confirmAfterSave={bulkModalState.confirmAfterSave}
        initialFocusKey={bulkModalState.focusKey}
        onClose={() => setBulkModalState({ open: false, confirmAfterSave: false, focusKey: null })}
        onConfirmAdd={(itemsToSave) => {
          void handleBulkSave(itemsToSave);
        }}
      />

      <ConfirmActionModal
        isOpen={deleteRowIdx !== null}
        title="Delete Ledger Row?"
        message={
          deleteRowEntry
            ? `Are you sure you want to delete Row ${(deleteRowIdx ?? 0) + 2} (${deleteRowEntry.item || deleteRowEntry.customer_name || "entry"}) from this page?`
            : ""
        }
        confirmLabel="Yes, Delete Row"
        variant="danger"
        onCancel={() => setDeleteRowIdx(null)}
        onConfirm={() => {
          if (deleteRowIdx === null) return;
          const idxToRemove = deleteRowIdx;
          updateEntries((prev) => prev.filter((_, i) => i !== idxToRemove));
          setDeleteRowIdx(null);
          toast.info(`Removed Row ${idxToRemove + 2}.`);
        }}
      />

      <ConfirmActionModal
        isOpen={confirmModalOpen}
        title="Confirm & Save to Ledger?"
        message={`Are you sure you want to commit ${entries.length} ${entries.length === 1 ? "entry" : "entries"} (₱${totals.computedTotal.toFixed(2)}) to the ledger?`}
        confirmLabel="Yes, Save to Ledger"
        variant={confirmVariant}
        notices={confirmNotices}
        busy={submitting}
        onCancel={() => setConfirmModalOpen(false)}
        onConfirm={() => {
          setConfirmModalOpen(false);
          void confirm(entries, writtenTotal);
        }}
      />
    </div>
  );
}
