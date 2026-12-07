"use client";

import React, { useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, ShieldAlert } from "lucide-react";
import type { AuditLogRow } from "@/services/admin/audit-logs";

function formatTimestamp(iso: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Manila",
  }).format(new Date(iso));
}

function StatusLabel({ status }: { status: AuditLogRow["status"] }) {
  if (status === "success") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-paid">
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Success</span>
      </span>
    );
  }
  if (status === "denied") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-margin">
        <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Denied</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-margin">
      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>Error</span>
    </span>
  );
}

export function AuditLogsTable({ logs }: { logs: AuditLogRow[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (logs.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-muted">
        No audit events match the active filters.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-rule bg-paper text-xs font-bold uppercase tracking-wide text-muted">
            <th className="py-3 px-4">Timestamp (PHT)</th>
            <th className="py-3 px-4">Action</th>
            <th className="py-3 px-4">Outcome</th>
            <th className="py-3 px-4">Target</th>
            <th className="py-3 px-4">Store</th>
            <th className="py-3 px-4 text-right">Details</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule text-sm">
          {logs.map((log) => {
            const isOpen = expandedId === log.id;
            return (
              <React.Fragment key={log.id}>
                <tr className="paper-row">
                  <td className="py-3 px-4 whitespace-nowrap tabular-nums text-xs text-muted">
                    {formatTimestamp(log.occurred_at)}
                  </td>
                  <td className="py-3 px-4 font-semibold text-pencil">{log.action}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <StatusLabel status={log.status} />
                  </td>
                  <td className="py-3 px-4 text-xs text-pencil tabular-nums">
                    {log.target_type || "—"}
                    {log.target_id ? ` · ${log.target_id.slice(0, 18)}` : ""}
                  </td>
                  <td className="py-3 px-4 text-xs text-muted tabular-nums">
                    {log.store_id ? log.store_id.slice(0, 8) : "System"}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : log.id)}
                      aria-expanded={isOpen}
                      className="inline-flex items-center gap-1 min-h-[48px] px-2.5 rounded-row text-xs font-semibold text-ink hover:bg-paper cursor-pointer"
                    >
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>Metadata</span>
                    </button>
                  </td>
                </tr>
                {isOpen && (
                  <tr className="bg-paper">
                    <td colSpan={6} className="px-4 py-3 text-xs text-pencil tabular-nums">
                      <div className="flex flex-wrap gap-x-6 gap-y-1">
                        <span>Event ID: {log.id}</span>
                        <span>Actor ID: {log.actor_id ?? "System / Unauthenticated"}</span>
                        <span>Store ID: {log.store_id ?? "None"}</span>
                      </div>
                      <p className="mt-2 font-medium text-muted break-all">
                        Metadata: {JSON.stringify(log.metadata ?? {})}
                      </p>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
