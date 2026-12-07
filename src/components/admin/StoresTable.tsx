"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import type { AdminStoreSummary } from "@/services/admin/ledgers";
import { Amount } from "@/components/shared/Amount";

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeZone: "Asia/Manila",
  }).format(new Date(iso));
}

export function StoresTable({ stores }: { stores: AdminStoreSummary[] }) {
  const router = useRouter();

  if (stores.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-muted">
        No sari-sari stores registered yet.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-rule bg-paper text-xs font-bold uppercase tracking-wide text-muted">
            <th className="py-3 px-4">Store Name</th>
            <th className="py-3 px-4">Owner</th>
            <th className="py-3 px-4 text-right">Customers</th>
            <th className="py-3 px-4 text-right">Pages</th>
            <th className="py-3 px-4 text-right">Confirmed Entries</th>
            <th className="py-3 px-4 text-right">Net Utang</th>
            <th className="py-3 px-4">Created</th>
            <th className="py-3 px-4 text-right">View</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule text-sm">
          {stores.map((store) => (
            <tr
              key={store.id}
              onClick={() => router.push(`/admin/stores/${store.id}`)}
              className="paper-row cursor-pointer"
            >
              <td className="py-3 px-4 font-bold text-pencil">{store.name}</td>
              <td className="py-3 px-4 text-xs text-muted">
                {store.owner_email ?? store.owner_id.slice(0, 8)}
              </td>
              <td className="py-3 px-4 text-right tabular-nums">{store.customer_count}</td>
              <td className="py-3 px-4 text-right tabular-nums">{store.page_count}</td>
              <td className="py-3 px-4 text-right tabular-nums">
                {store.confirmed_entry_count}
              </td>
              <td className="py-3 px-4 text-right whitespace-nowrap">
                <Amount amount={store.net_utang} size="sm" />
              </td>
              <td className="py-3 px-4 whitespace-nowrap tabular-nums text-xs text-muted">
                {formatDate(store.created_at)}
              </td>
              <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                <Link
                  href={`/admin/stores/${store.id}`}
                  aria-label={`Open read-only ledger for ${store.name}`}
                  className="inline-flex items-center gap-1 min-h-[48px] px-3 rounded-row text-xs font-semibold text-ink hover:bg-paper"
                >
                  <span>Inspect</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
