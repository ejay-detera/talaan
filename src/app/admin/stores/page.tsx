"use client";

import React, { useEffect, useState } from "react";
import type { AdminStoreSummary } from "@/services/admin/ledgers";
import { StoresTable } from "@/components/admin/StoresTable";
import { toast } from "@/lib/toast";

export default function AdminStoresPage() {
  const [stores, setStores] = useState<AdminStoreSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/stores", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          const msg = data?.error?.message || "Unable to load stores.";
          setError(msg);
          toast.error(msg);
        } else {
          setError(null);
          setStores(data.stores ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          const msg = "Network error while loading user stores.";
          setError(msg);
          toast.error(msg);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-pencil tracking-tight">
          All User Ledgers
        </h1>
        <p className="text-sm text-muted">
          Click any store row to inspect its Talaan ledger in strict read-only mode.
        </p>
      </header>

      <section className="rounded-sheet bg-sheet border border-rule shadow-paper overflow-hidden">
        {error && (
          <div role="alert" className="p-4 border-b border-rule text-sm font-semibold text-margin">
            {error}
          </div>
        )}
        {!error && stores === null && (
          <div className="p-8 text-sm text-muted">Loading user stores...</div>
        )}
        {stores !== null && <StoresTable stores={stores} />}
      </section>
    </div>
  );
}
