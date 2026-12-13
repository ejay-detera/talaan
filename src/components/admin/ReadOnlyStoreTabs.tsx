"use client";

import React, { useState } from "react";
import { AlertCircle, CheckCircle2, Lock } from "lucide-react";
import type { ReadOnlyStoreLedger } from "@/services/admin/ledgers";
import { Amount } from "@/components/shared/Amount";

type TabKey = "entries" | "customers" | "pages";

function formatShortDate(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeZone: "Asia/Manila",
  }).format(new Date(iso));
}

export function ReadOnlyStoreTabs({ ledger }: { ledger: ReadOnlyStoreLedger }) {
  const [tab, setTab] = useState<TabKey>("entries");

  return (
    <section className="rounded-sheet bg-sheet border border-rule shadow-paper overflow-hidden">
      <div
        role="tablist"
        aria-label="Store ledger sections"
        className="flex flex-wrap border-b border-rule bg-paper px-3 pt-2 gap-1"
      >
        {(
          [
            { key: "entries", label: `Entries (${ledger.entries.length})` },
            { key: "customers", label: `Customers (${ledger.customers.length})` },
            { key: "pages", label: `Notebook Pages (${ledger.pages.length})` },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.key)}
              className={`min-h-[48px] px-4 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                active
                  ? "bg-sheet text-ink border-ink"
                  : "text-muted border-transparent hover:text-pencil"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "entries" && (
        <div className="overflow-x-auto">
          {ledger.entries.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted">No entries recorded.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-rule bg-paper text-xs font-bold uppercase tracking-wide text-muted">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Item</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule text-sm">
                {ledger.entries.map((e) => (
                  <tr key={e.id} className="paper-row">
                    <td className="py-3 px-4 whitespace-nowrap tabular-nums text-xs text-muted">
                      {formatShortDate(e.created_at)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-pencil">
                      {e.customer_name || (e.entry_type === "cash_sale" ? "Walk-in Cash" : "Unassigned")}
                    </td>
                    <td className="py-3 px-4 text-pencil">{e.item}</td>
                    <td className="py-3 px-4 text-xs font-semibold text-muted capitalize">
                      {e.entry_type.replace("_", " ")}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {e.confirmed_by_user ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-paid">
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>Confirmed</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-margin">
                          <AlertCircle className="w-4 h-4" aria-hidden="true" />
                          <span>Needs Review</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Amount amount={e.amount} type={e.entry_type} size="sm" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "customers" && (
        <div className="overflow-x-auto">
          {ledger.customers.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted">No customers recorded.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-rule bg-paper text-xs font-bold uppercase tracking-wide text-muted">
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Contact PII</th>
                  <th className="py-3 px-4 text-right">Credit Limit</th>
                  <th className="py-3 px-4 text-right">Net Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule text-sm">
                {ledger.customers.map((c) => (
                  <tr key={c.id} className="paper-row">
                    <td className="py-3 px-4 font-semibold text-pencil">{c.name}</td>
                    <td className="py-3 px-4 text-xs text-muted">
                      {c.has_phone || c.has_email ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-pencil">
                          <Lock className="w-3.5 h-3.5 text-ink" aria-hidden="true" />
                          <span>
                            Encrypted ({[c.has_phone ? "Phone" : "", c.has_email ? "Email" : ""].filter(Boolean).join(", ")})
                          </span>
                        </span>
                      ) : (
                        <span>Not stored</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {c.credit_limit !== null ? <Amount amount={c.credit_limit} size="sm" /> : "—"}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Amount amount={c.net_balance} size="sm" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "pages" && (
        <div className="overflow-x-auto">
          {ledger.pages.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted">No notebook pages uploaded.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-rule bg-paper text-xs font-bold uppercase tracking-wide text-muted">
                  <th className="py-3 px-4">Page Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Model</th>
                  <th className="py-3 px-4 text-right">Written Total</th>
                  <th className="py-3 px-4 text-right">Computed Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule text-sm">
                {ledger.pages.map((p) => (
                  <tr key={p.id} className="paper-row">
                    <td className="py-3 px-4 whitespace-nowrap tabular-nums text-xs text-muted">
                      {formatShortDate(p.page_date ?? p.created_at)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-pencil capitalize">
                      {p.status.replace("_", " ")}
                      {p.has_page_discrepancy ? " (Discrepancy)" : ""}
                    </td>
                    <td className="py-3 px-4 text-xs text-muted">{p.model}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {p.written_total !== null ? <Amount amount={p.written_total} size="sm" /> : "—"}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Amount amount={p.computed_total} size="sm" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
