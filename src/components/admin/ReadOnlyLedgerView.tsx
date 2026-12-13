"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import type { ReadOnlyStoreLedger } from "@/services/admin/ledgers";
import { Amount } from "@/components/shared/Amount";
import { ReadOnlyStoreTabs } from "@/components/admin/ReadOnlyStoreTabs";

export function ReadOnlyLedgerView({ ledger }: { ledger: ReadOnlyStoreLedger }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/stores"
          className="inline-flex items-center gap-1.5 min-h-[48px] px-3 -ml-3 rounded-row text-sm font-semibold text-ink hover:bg-sheet"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to All User Ledgers</span>
        </Link>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-row border border-margin bg-sheet text-xs font-bold text-margin">
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          <span>READ-ONLY AUDIT VIEW</span>
        </div>
      </div>

      <header className="space-y-1">
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-pencil tracking-tight">
          {ledger.store.name}
        </h1>
        <p className="text-sm text-muted">
          Owner: {ledger.store.owner_email ?? "Unknown"} · Read-only inspection (edits, confirmations, and customer PII decryption disabled)
        </p>
      </header>

      <section
        aria-label="Store Totals"
        className="rounded-sheet bg-sheet border border-rule shadow-paper grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 divide-x divide-rule overflow-hidden"
      >
        <div className="p-4">
          <p className="text-xs font-semibold text-muted">Net Utang Owed</p>
          <div className="mt-1">
            <Amount amount={ledger.totals.net_utang} size="lg" />
          </div>
        </div>
        <div className="p-4">
          <p className="text-xs font-semibold text-muted">Confirmed Credits</p>
          <div className="mt-1">
            <Amount amount={ledger.totals.confirmed_credits} size="base" />
          </div>
        </div>
        <div className="p-4">
          <p className="text-xs font-semibold text-muted">Confirmed Payments</p>
          <div className="mt-1">
            <Amount amount={ledger.totals.confirmed_payments} type="payment" size="base" />
          </div>
        </div>
        <div className="p-4">
          <p className="text-xs font-semibold text-muted">Cash Sales</p>
          <div className="mt-1">
            <Amount amount={ledger.totals.cash_sales} size="base" />
          </div>
        </div>
        <div className="p-4">
          <p className="text-xs font-semibold text-muted">Confirmed Entries</p>
          <p className="mt-1 text-xl font-bold text-pencil tabular-nums">
            {ledger.totals.confirmed_entries}
          </p>
        </div>
      </section>

      <ReadOnlyStoreTabs ledger={ledger} />
    </div>
  );
}
