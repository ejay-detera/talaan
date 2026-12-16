"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "@/lib/toast";
import type { AuditLogRow } from "@/services/admin/audit-logs";
import { AuditLogFilters } from "@/components/admin/AuditLogFilters";
import { AuditLogsTable } from "@/components/admin/AuditLogsTable";

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const limit = 25;

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (action) params.set("action", action);
    if (status) params.set("status", status);
    if (from) params.set("from", from);
    if (to) params.set("to", to);

    fetch(`/api/admin/audit-logs?${params.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          const msg = data?.error?.message || "Unable to load audit logs.";
          setError(msg);
          toast.error(msg);
        } else {
          setError(null);
          setLogs(data.logs ?? []);
          setTotal(data.total ?? 0);
        }
      })
      .catch(() => {
        if (!cancelled) {
          const msg = "Network error while loading audit logs.";
          setError(msg);
          toast.error(msg);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, action, status, from, to]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-pencil tracking-tight">
          Audit Logs
        </h1>
        <p className="text-sm text-muted">
          Append-only security, ledger confirmation, notification, and backup events across Talaan.
        </p>
      </header>

      <section className="rounded-sheet bg-sheet border border-rule shadow-paper overflow-hidden">
        <AuditLogFilters
          action={action}
          status={status}
          from={from}
          to={to}
          onActionChange={(v) => { setLoading(true); setPage(1); setAction(v); }}
          onStatusChange={(v) => { setLoading(true); setPage(1); setStatus(v); }}
          onFromChange={(v) => { setLoading(true); setPage(1); setFrom(v); }}
          onToChange={(v) => { setLoading(true); setPage(1); setTo(v); }}
          onReset={() => {
            setLoading(true);
            setPage(1);
            setAction("");
            setStatus("");
            setFrom("");
            setTo("");
          }}
        />

        {error && (
          <div role="alert" className="p-4 border-b border-rule text-sm font-medium text-margin">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-8 text-sm text-muted">Loading audit events...</div>
        ) : (
          <AuditLogsTable logs={logs} />
        )}

        <div className="p-4 border-t border-rule flex flex-wrap items-center justify-between gap-3 text-xs font-semibold text-muted">
          <span className="tabular-nums">
            Showing page {page} of {totalPages} ({total} total events)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => { setLoading(true); setPage((p) => Math.max(1, p - 1)); }}
              className="inline-flex items-center gap-1 min-h-[48px] px-3 rounded-row border border-rule bg-sheet text-pencil disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => { setLoading(true); setPage((p) => p + 1); }}
              className="inline-flex items-center gap-1 min-h-[48px] px-3 rounded-row border border-rule bg-sheet text-pencil disabled:opacity-40 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
