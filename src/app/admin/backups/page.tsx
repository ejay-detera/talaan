"use client";

import React, { useEffect, useState } from "react";
import type { SystemBackupsSummary } from "@/services/admin/backups";
import { BackupsPanel } from "@/components/admin/BackupsPanel";
import { toast } from "@/lib/toast";

export default function AdminBackupsPage() {
  const [summary, setSummary] = useState<SystemBackupsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/backups", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          const msg = data?.error?.message || "Unable to load backups.";
          setError(msg);
          toast.error(msg);
        } else {
          setError(null);
          setSummary(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          const msg = "Network error while loading backup history.";
          setError(msg);
          toast.error(msg);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-pencil tracking-tight">
          Encrypted System Backups
        </h1>
        <p className="text-sm text-muted">
          Create, inspect, and download encrypted .talaan.enc archives stored in private bucket system-backups.
        </p>
      </header>

      {error && (
        <div role="alert" className="p-4 rounded-sheet bg-sheet border border-margin text-sm font-semibold text-margin">
          {error}
        </div>
      )}

      {!error && !summary && (
        <div className="p-8 rounded-sheet bg-sheet border border-rule text-sm text-muted">
          Loading backup archive inventory...
        </div>
      )}

      {summary && (
        <BackupsPanel
          summary={summary}
          onBackupCreated={() => setReloadTick((n) => n + 1)}
        />
      )}
    </div>
  );
}
