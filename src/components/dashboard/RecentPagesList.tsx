"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  BookOpen,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Eye,
} from "lucide-react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { Amount } from "@/components/shared/Amount";

export interface PreviewRow {
  customer_name: string;
  item: string;
  amount: number;
}

export interface PageListItem {
  id: string;
  page_date: string | null;
  written_total: number | null;
  computed_total: number;
  has_page_discrepancy: boolean;
  status: string;
  retake_reason?: string | null;
  model: string;
  created_at: string;
}

interface RecentPagesListProps {
  pages: PageListItem[];
  previewRows?: PreviewRow[];
  previewRowsByPageId?: Record<string, PreviewRow[]>;
  pageEntryCounts?: Record<string, number>;
  className?: string;
}

const DEFAULT_SAMPLE_ROWS: PreviewRow[] = [
  { customer_name: "Aling Nena", item: "Lucky Me", amount: 36 },
  { customer_name: "Kuya Jun", item: "Coke Mismo", amount: 40 },
  { customer_name: "Mang Jose", item: "bayad", amount: 50 },
];

/**
 * RecentPagesList
 *
 * Implements the "Notebook pages" (Mga pahina ng notebook) card.
 * Styled as a physical spiral-bound counter notebook pad with hole-punched binder strip,
 * realistic stacked paper preview with authentic cursive entries, interactive page changing,
 * and verified totals.
 */
export function RecentPagesList({
  pages,
  previewRows = DEFAULT_SAMPLE_ROWS,
  previewRowsByPageId,
  pageEntryCounts,
  className = "",
}: RecentPagesListProps) {
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [rowsContainerRef] = useAutoAnimate<HTMLDivElement>();

  if (pages.length === 0) {
    return (
      <div
        className={`rounded-row border border-rule bg-[#FFFEFB] p-6 text-center space-y-3 shadow-paper select-none ${className}`}
      >
        <div
          className="flex items-center justify-center gap-1.5 pb-2 border-b border-rule/50"
          aria-hidden="true"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-paper border border-[#C5D0B4]" />
          <span className="w-2.5 h-2.5 rounded-full bg-paper border border-[#C5D0B4]" />
          <span className="w-2.5 h-2.5 rounded-full bg-paper border border-[#C5D0B4]" />
        </div>
        <div className="w-10 h-10 rounded-full bg-paper border border-rule flex items-center justify-center mx-auto text-ink/70">
          <BookOpen className="w-5 h-5" />
        </div>
        <p className="text-sm font-bold text-pencil font-sans">
          No notebook pages recorded yet
        </p>
        <p className="text-xs text-muted font-sans max-w-xs mx-auto">
          Tap the Scan Page button to photograph your store notebook at the counter.
        </p>
      </div>
    );
  }

  const safeIndex = Math.min(Math.max(0, activePageIndex), pages.length - 1);
  const currentPage = pages[safeIndex];

  const isConfirmed = currentPage.status === "confirmed";
  const isRetake = currentPage.status === "retake_requested";
  const isNeedsReview = currentPage.status === "needs_review";

  let formattedDate = currentPage.page_date || "Recent";
  if (currentPage.page_date) {
    try {
      const parts = currentPage.page_date.split("-");
      if (parts.length === 3) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        formattedDate = new Intl.DateTimeFormat("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
        }).format(d);
      }
    } catch {
      formattedDate = currentPage.page_date;
    }
  }

  // Determine preview entries for the active page
  const pageEntries = previewRowsByPageId?.[currentPage.id];
  const rowsToDisplay =
    pageEntries && pageEntries.length > 0
      ? pageEntries
      : safeIndex === 0 && previewRows && previewRows.length > 0
      ? previewRows
      : [];

  const rowCount =
    pageEntryCounts?.[currentPage.id] ||
    (rowsToDisplay.length > 0 ? rowsToDisplay.length : 3);

  return (
    <div
      className={`rounded-row border border-rule bg-[#FFFEFB] overflow-hidden shadow-paper select-none ${className}`}
    >
      {/* Top Physical Spiral Spine & Header */}
      <div className="relative pt-3 bg-[#E9EFE0] border-b-2 border-[#C7D2B6] select-none">
        {/* Wire Spiral Rings + Punched Holes */}
        <div className="px-5 flex items-center justify-between gap-1.5 mb-2" aria-hidden="true">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="flex flex-col items-center">
              <span className="w-1.5 h-3.5 rounded-xs border-2 border-[#5B6457] bg-paper -mt-4 mb-0.5 block" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#D5DEC6] border border-[#AEB99B] block" />
            </div>
          ))}
        </div>

        <div className="px-4 pb-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-sans font-bold tracking-wider uppercase text-pencil whitespace-nowrap">
            Notebook Pages
          </span>

          {/* Quick Page Selector */}
          {pages.length > 1 ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActivePageIndex((prev) => Math.max(0, prev - 1))}
                disabled={safeIndex === 0}
                className="p-1.5 rounded-xs text-muted hover:text-pencil hover:bg-sheet active:scale-95 disabled:opacity-25 disabled:pointer-events-none transition-all cursor-pointer"
                aria-label="Previous notebook page"
                title="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-bold text-pencil font-sans tabular-nums px-1">
                Page {safeIndex + 1} of {pages.length}
              </span>
              <button
                type="button"
                onClick={() => setActivePageIndex((prev) => Math.min(pages.length - 1, prev + 1))}
                disabled={safeIndex === pages.length - 1}
                className="p-1.5 rounded-xs text-muted hover:text-pencil hover:bg-sheet active:scale-95 disabled:opacity-25 disabled:pointer-events-none transition-all cursor-pointer"
                aria-label="Next notebook page"
                title="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <span className="text-xs font-semibold text-muted font-sans">
              1 page
            </span>
          )}
        </div>
      </div>

      {/* Featured Physical Notebook Leaf */}
      <div className="p-4 sm:p-5 space-y-4">
        {/* Layered Stack Paper Graphic with Interactive Sheet Tabs */}
        <div className="relative mx-auto my-1 max-w-[340px] sm:max-w-[380px]">
          {safeIndex < pages.length - 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setActivePageIndex((prev) => Math.min(pages.length - 1, prev + 1))
                }
                className="absolute inset-0 translate-x-2.5 translate-y-2.5 bg-[#EAEFE2] rounded-xs border border-rule/80 hover:translate-x-3 hover:translate-y-3 transition-transform cursor-pointer focus:outline-none"
                title={`Turn to page ${safeIndex + 2}`}
                aria-label={`Turn to page ${safeIndex + 2}`}
              />
              <button
                type="button"
                onClick={() =>
                  setActivePageIndex((prev) => Math.min(pages.length - 1, prev + 1))
                }
                className="absolute inset-0 translate-x-1.5 translate-y-1.5 bg-[#F5F8F0] rounded-xs border border-rule hover:translate-x-2 hover:translate-y-2 transition-transform cursor-pointer focus:outline-none"
                title={`Turn to page ${safeIndex + 2}`}
                aria-label={`Turn to page ${safeIndex + 2}`}
              />
            </>
          )}

          {safeIndex > 0 && (
            <button
              type="button"
              onClick={() => setActivePageIndex((prev) => Math.max(0, prev - 1))}
              className="absolute inset-0 -translate-x-1.5 -translate-y-1 bg-[#EEF3E6] rounded-xs border border-rule/80 hover:-translate-x-2 hover:-translate-y-1.5 transition-transform cursor-pointer focus:outline-none"
              title={`Turn back to page ${safeIndex}`}
              aria-label={`Turn back to page ${safeIndex}`}
            />
          )}

          {/* Foreground Ruled Notebook Sheet with Double Red Margin */}
          <div
            key={currentPage.id}
            className="notebook relative paper-lift rounded-xs border border-[#C7D2B6] shadow-[0_4px_14px_rgba(35,38,43,0.08)] pl-11 pr-4 pt-3 pb-4 overflow-hidden animate-in fade-in-50 duration-200"
          >
            {/* Double Red Margin Gutter */}
            <div className="absolute left-7 top-0 bottom-0 w-[1px] bg-margin/75 pointer-events-none" aria-hidden="true" />
            <div className="absolute left-8 top-0 bottom-0 w-[1px] bg-margin/45 pointer-events-none" aria-hidden="true" />

            {/* Notebook Sheet Header */}
            <div className="flex items-center justify-between h-[24px] text-xs font-hand text-muted select-none">
              <span className="font-bold text-ink">Counter Listahan</span>
              <span className="font-semibold text-pencil tabular-nums">
                Page {safeIndex + 1}
              </span>
            </div>

            {/* Handwritten cursive line entries aligned to 24px ruled grid */}
            <div ref={rowsContainerRef} className="font-hand text-pencil text-lg leading-[24px] select-text min-h-[96px]">
              {rowsToDisplay.length > 0 ? (
                rowsToDisplay.map((row, idx) => (
                  <div
                    key={idx}
                    className="h-[24px] flex items-baseline justify-between gap-3"
                  >
                    <span className="truncate">
                      {row.customer_name} - {row.item}
                    </span>
                    <span className="tabular-nums flex-shrink-0 font-bold text-ink">
                      {row.amount > 0 ? row.amount.toFixed(0) : "—"}
                    </span>
                  </div>
                ))
              ) : (
                <div className="py-5 text-center font-sans text-xs text-muted space-y-1 leading-normal">
                  <p className="font-bold text-pencil">Page recorded in ledger</p>
                  <p>Click Open ledger below to review full line items.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Paper Page Turn Controls Bar */}
        {pages.length > 1 && (
          <div className="flex items-center justify-between gap-2 pt-1 pb-1">
            <button
              type="button"
              onClick={() => setActivePageIndex((prev) => Math.max(0, prev - 1))}
              disabled={safeIndex === 0}
              className="inline-flex items-center gap-1.5 px-3 min-h-[48px] rounded-row border border-rule bg-sheet text-pencil hover:bg-paper active:scale-95 disabled:opacity-30 disabled:pointer-events-none transition-all text-xs font-semibold shadow-xs"
            >
              <ChevronLeft className="w-3.5 h-3.5 text-muted" />
              <span>Previous page</span>
            </button>

            {/* Dot indicators */}
            <div className="flex items-center gap-1.5">
              {pages.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActivePageIndex(idx)}
                  className={`h-2 rounded-xs transition-all ${
                    idx === safeIndex
                      ? "w-6 bg-ink"
                      : "w-2 bg-rule/80 hover:bg-muted"
                  }`}
                  aria-label={`Go to page ${idx + 1}`}
                  title={`Page ${idx + 1} (${p.page_date || "Counter List"})`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setActivePageIndex((prev) => Math.min(pages.length - 1, prev + 1))
              }
              disabled={safeIndex === pages.length - 1}
              className="inline-flex items-center gap-1.5 px-3 min-h-[48px] rounded-row border border-rule bg-sheet text-pencil hover:bg-paper active:scale-95 disabled:opacity-30 disabled:pointer-events-none transition-all text-xs font-semibold shadow-xs"
            >
              <span>Next page</span>
              <ChevronRight className="w-3.5 h-3.5 text-muted" />
            </button>
          </div>
        )}

        {/* Page Metadata & Verified Totals */}
        <div className="pt-2 space-y-2 border-t border-rule/60">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted font-sans">
              Page of {formattedDate}
            </p>
            <span className="text-xs font-bold text-muted font-sans">
              Page {safeIndex + 1} of {pages.length}
            </span>
          </div>

          <div>
            <Amount
              amount={currentPage.computed_total}
              size="lg"
              className="text-3xl font-black text-pencil tracking-tight font-sans tabular-nums block"
            />
          </div>

          <p className="text-xs text-muted font-sans">
            Computed by code, {rowCount} {rowCount === 1 ? "row" : "rows"}
          </p>

          {/* Status Indicator */}
          <div className="pt-1">
            {isConfirmed && (
              <div className="flex items-center gap-1.5 text-sm font-bold text-paid">
                <CheckCircle2 className="w-4 h-4 text-paid" />
                <span>Confirmed in ledger</span>
              </div>
            )}
            {isNeedsReview && (
              <div className="flex items-center gap-1.5 text-sm font-bold text-margin">
                <AlertTriangle className="w-4 h-4 text-margin" />
                <span>Needs review</span>
              </div>
            )}
            {isRetake && (
              <div className="flex items-center gap-1.5 text-sm font-bold text-margin">
                <XCircle className="w-4 h-4 text-margin" />
                <span>Retake photo</span>
              </div>
            )}
            {!isConfirmed && !isNeedsReview && !isRetake && (
              <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <Clock className="w-4 h-4 text-ink" />
                <span>Reading page...</span>
              </div>
            )}
          </div>

          {/* Action Button: Open Ledger */}
          <div className="pt-2">
            <Link
              href={`/pages/${currentPage.id}/review`}
              className="inline-flex items-center justify-center px-4 py-2 rounded-row border border-rule bg-sheet text-pencil hover:bg-paper active:scale-[0.99] font-bold text-sm shadow-sm transition-all paper-press"
            >
              Open ledger
            </Link>
          </div>
        </div>
      </div>

      {/* Older Pages List (if > 1 page) */}
      {pages.length > 1 && (
        <div className="border-t border-rule divide-y divide-rule/60 bg-[#F6F9EF]/50">
          <div className="px-5 py-2.5 bg-[#EDF3E4]/70 flex items-center justify-between">
            <span className="text-xs font-bold text-muted uppercase tracking-wider font-sans">
              All notebook pages ({pages.length})
            </span>
            <span className="text-xs font-medium text-muted font-sans">
              Click row to view on paper
            </span>
          </div>
          {pages.map((p, idx) => {
            const isCurrent = idx === safeIndex;
            return (
              <div
                key={p.id}
                onClick={() => setActivePageIndex(idx)}
                className={`paper-row px-5 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                  isCurrent
                    ? "bg-sheet ring-1 ring-inset ring-ink/20 shadow-xs"
                    : "hover:bg-sheet/70"
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-pencil font-sans">
                      {p.page_date || `Counter List #${idx + 1}`}
                    </p>
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-ink bg-ink/10 px-1.5 py-0.5 rounded">
                        <Eye className="w-3 h-3" />
                        <span>Active</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted font-sans capitalize">
                    {p.status === "confirmed"
                      ? "Confirmed"
                      : p.status.replace("_", " ")}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <Amount
                    amount={p.computed_total}
                    size="base"
                    className="font-bold text-pencil tabular-nums"
                  />
                  <Link
                    href={`/pages/${p.id}/review`}
                    onClick={(e) => e.stopPropagation()}
                    className="p-1 rounded text-muted hover:text-ink hover:bg-paper transition-colors"
                    title="Open full ledger"
                    aria-label={`Open ledger for page ${p.page_date || idx + 1}`}
                  >
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
