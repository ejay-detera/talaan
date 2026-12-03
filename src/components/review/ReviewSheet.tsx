"use client";

import React, { useState } from "react";
import { useConfirmLedgerPage } from "@/hooks/useConfirmLedgerPage";
import { Plus, CheckCircle2, AlertTriangle } from "lucide-react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { NotebookStrip } from "./NotebookStrip";
import { ExcelReviewRow } from "./ExcelReviewRow";
import { TwoPlyProofBar } from "./TwoPlyProofBar";
import { useReviewDraft } from "@/hooks/useReviewDraft";
import { computePageTotals, checkRowDiscrepancy, toCentavos, toPesos } from "@/lib/ledger/math";
import { normalizeItemName } from "@/lib/ledger/margin";
import type { ReviewEntry, ReviewCustomerCandidate } from "@/types/ledger";

interface ReviewSheetProps {
  page: {
    id: string;
    page_date: string | null;
    written_total: number | null;
    status: string;
    model: string;
  };
  initialEntries: ReviewEntry[];
  customerCandidates: ReviewCustomerCandidate[];
  catalog: { normalized_name: string; unit_price: number }[];
  imageUrl?: string | null;
}

/**
 * ReviewSheet
 *
 * Implements the interactive spreadsheet review ledger interface.
 * Features a live formula bar, Excel coordinate columns (A-G),
 * auto-recalculating cells, inline mismatch resolution, and atomic ledger commit.
 */
export function ReviewSheet({
  page,
  initialEntries,
  customerCandidates,
  catalog,
  imageUrl,
}: ReviewSheetProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [tableBodyRef] = useAutoAnimate<HTMLTableSectionElement>();

  const {
    entries,
    writtenTotal,
    updateEntries,
    clearDraft,
  } = useReviewDraft(page.id, initialEntries, page.written_total);

  // Compute live deterministic totals
  const totals = computePageTotals(entries, writtenTotal ?? undefined);
  const prices = new Map(catalog.map((item) => [item.normalized_name, item.unit_price]));
  const projected = new Map(customerCandidates.map((candidate) => [candidate.id, toCentavos(candidate.current_balance ?? 0)]));
  const customerNames = new Map(customerCandidates.map((candidate) => [candidate.name.trim().toLowerCase(), candidate.id]));
  const previousBalances = entries.map((entry) => {
    if (entry.entry_type === "cash_sale") return undefined;
    const id = entry.customer_id ?? customerNames.get((entry.extracted_customer_name || entry.customer_name).trim().toLowerCase());
    if (!id) return undefined;
    const before = projected.get(id) ?? 0;
    projected.set(id, entry.entry_type === "credit" ? before + toCentavos(entry.amount) : Math.max(0, before - toCentavos(entry.amount)));
    return toPesos(before);
  });

  // Check validation conditions
  const hasUnresolvedMismatch = entries.some(
    (e) => checkRowDiscrepancy(e.quantity ?? undefined, e.unit_price ?? undefined, e.amount) && !e.accept_written
  );
  const hasMissingCustomer = entries.some(
    (e) => (e.entry_type === "credit" || e.entry_type === "payment") && !e.customer_id && !e.extracted_customer_name?.trim()
  );
  const hasNoEntries = entries.length === 0;

  let disabledReason: string | null = null;
  if (hasNoEntries) disabledReason = "At least one transaction row is required.";
  else if (hasUnresolvedMismatch) disabledReason = "Choose 'Use Computed' or 'Keep Written' for each math mismatch.";
  else if (hasMissingCustomer) disabledReason = "Select or enter a customer for each Credit or Payment row.";

  const isConfirmDisabled = hasNoEntries || hasUnresolvedMismatch || hasMissingCustomer;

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

  const { confirm, submitting, submitError } = useConfirmLedgerPage(page.id, clearDraft);

  const handleAddRow = () => {
    updateEntries((prev) => [
      ...prev,
      {
        customer_name: "",
        item: "",
        quantity: 1,
        unit_price: 0,
        amount: 0,
        entry_type: "credit",
        confidence: 1.0,
        needs_review: false,
        line_discrepancy: false,
      },
    ]);
    setSelectedIdx(entries.length);
  };

  return (
    <div className="relative space-y-4 w-full max-w-full min-w-0">
      {/* Collapsible Notebook Preview Strip */}
      <NotebookStrip imageUrl={imageUrl} />

      {submitError && (
        <div
          role="alert"
          className="p-3.5 rounded-row bg-[#FDF2F2] border border-margin text-margin text-xs font-bold"
        >
          {submitError}
        </div>
      )}

      {/* Spreadsheet Review Container */}
      <div className="relative rounded-sheet border border-rule bg-sheet shadow-paper overflow-hidden select-none w-full max-w-full min-w-0">
        {/* Authoritative Red Margin Line drawn down sheet */}
        <div className="margin-draw absolute left-0 top-0 bottom-0 w-[3px] bg-margin z-10 pointer-events-none" />
        {/* Formula Bar */}
        <div className="border-b border-rule bg-paper/30 flex items-stretch divide-x divide-rule w-full max-w-full min-w-0">
          {/* Cell Address Coordinate */}
          <div className="w-12 sm:w-16 h-10 flex items-center justify-center font-sans font-bold text-xs sm:text-sm text-pencil bg-sheet flex-shrink-0">
            {activeRowCoordinate}
          </div>

          {/* Function Symbol */}
          <div className="w-8 sm:w-10 h-10 flex items-center justify-center text-xs sm:text-sm font-serif italic text-muted flex-shrink-0 select-none">
            fx
          </div>

          {/* Formula Expression */}
          <div className="flex-1 min-w-0 h-10 px-2 sm:px-3 flex items-center font-sans text-xs sm:text-sm text-pencil truncate">
            {formulaText}
          </div>

          {/* Evaluated Value */}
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
              {/* Coordinate Row: Blank + A, B, C, D, E, F, G */}
              <tr className="bg-paper/50 border-b border-rule text-xs text-muted text-center font-semibold">
                <th scope="col" className="w-12 py-1.5 border-r border-rule bg-paper/80 font-normal">
                  {/* corner */}
                </th>
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal">A</th>
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal">B</th>
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal">C</th>
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal">D</th>
                <th scope="col" className="py-1.5 px-3 border-r border-rule font-normal">E</th>
                <th
                  scope="col"
                  className="py-1.5 px-3 border-r border-rule font-normal bg-[#E2E8D5] text-pencil font-bold"
                >
                  F
                </th>
                <th scope="col" className="py-1.5 px-3 font-normal">G</th>
              </tr>

              {/* Header Label Row: Row 1 */}
              <tr className="bg-sheet border-b border-rule font-bold text-xs text-pencil">
                <th
                  scope="row"
                  className="w-12 py-2.5 text-center border-r border-rule bg-paper/60 text-muted font-semibold"
                >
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
              {entries.map((entry, idx) => (
                <ExcelReviewRow
                  key={entry.id || `row-${idx}`}
                  index={idx}
                  entry={entry}
                  isSelected={selectedIdx === idx}
                  customerCandidates={customerCandidates}
                  precedingBalance={previousBalances[idx]}
                  catalogPrice={prices.get(normalizeItemName(entry.item))}
                  onSelect={() => setSelectedIdx(idx)}
                  onUpdate={(updated) =>
                    updateEntries((prev) =>
                      prev.map((item, i) => (i === idx ? updated : item))
                    )
                  }
                  onRemove={() =>
                    updateEntries((prev) => prev.filter((_, i) => i !== idx))
                  }
                />
              ))}

              {/* Row N+2: Written total in notebook */}
              <tr className="bg-sheet border-t-2 border-rule">
                <td className="w-12 py-2.5 text-center border-r border-rule bg-paper/60 text-xs font-semibold text-muted">
                  {entries.length + 2}
                </td>
                <td
                  colSpan={5}
                  className="py-2.5 px-4 border-r border-rule text-right font-medium text-muted text-xs sm:text-sm"
                >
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
                <td
                  colSpan={5}
                  className="py-2.5 px-4 border-r border-rule text-right font-bold text-pencil text-xs sm:text-sm"
                >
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
            {/* Sheet Tab */}
            <div className="px-3 sm:px-4 py-2 bg-sheet border-r border-rule border-b-2 border-b-ink font-bold text-xs sm:text-sm text-pencil shadow-sm truncate max-w-[140px] sm:max-w-none">
              {formattedDate}
            </div>

            {/* Insert Row Action */}
            <button
              type="button"
              onClick={handleAddRow}
              className="px-3 sm:px-3.5 py-2 min-h-[44px] text-xs font-bold text-ink hover:bg-paper/80 flex items-center gap-1.5 transition-colors cursor-pointer border-r border-rule flex-shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Insert Row</span>
            </button>
          </div>

          {/* Right Summary Info */}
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
        isConfirmDisabled={isConfirmDisabled}
        isSubmitting={submitting}
        disabledReason={disabledReason}
        onConfirm={() => { if (!isConfirmDisabled && !submitting) void confirm(entries, writtenTotal); }}
      />
    </div>
  );
}
