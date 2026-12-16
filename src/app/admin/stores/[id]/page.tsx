"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import type { ReadOnlyStoreLedger } from "@/services/admin/ledgers";
import { ReadOnlyLedgerView } from "@/components/admin/ReadOnlyLedgerView";
import { toast } from "@/lib/toast";

export default function AdminStoreDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [ledger, setLedger] = useState<ReadOnlyStoreLedger | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/stores/${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          const msg = data?.error?.message || "Unable to load store ledger.";
          setError(msg);
          toast.error(msg);
        } else {
          setError(null);
          setLedger(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          const msg = "Network error while loading store ledger.";
          setError(msg);
          toast.error(msg);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (error) {
    return (
      <div className="p-6 rounded-sheet bg-sheet border border-margin space-y-3">
        <p role="alert" className="text-sm font-semibold text-margin">
          {error}
        </p>
        <Link
          href="/admin/stores"
          className="inline-flex items-center min-h-[48px] px-4 rounded-row border border-rule bg-paper text-sm font-semibold text-pencil"
        >
          Return to User Ledgers
        </Link>
      </div>
    );
  }

  if (!ledger) {
    return (
      <div className="p-8 rounded-sheet bg-sheet border border-rule text-sm text-muted">
        Loading read-only store ledger...
      </div>
    );
  }

  return <ReadOnlyLedgerView ledger={ledger} />;
}
