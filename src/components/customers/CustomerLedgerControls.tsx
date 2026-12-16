"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ConfirmActionModal } from "@/components/shared/ConfirmActionModal";
import { toast } from "@/lib/toast";
import type { CustomerLedgerEntry } from "@/types/ledger";
import { computeAging } from "@/lib/ledger/aging";
import { toCentavos, toPesos } from "@/lib/ledger/math";

export function CustomerLedgerControls({ customerId, creditLimit, entries }: {
  customerId: string; creditLimit?: number | null; entries: CustomerLedgerEntry[];
}) {
  const router = useRouter();
  const [limit, setLimit] = useState(creditLimit?.toString() ?? "");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    { credit_limit: number | null } | { apply_from: string; amount: number } | null
  >(null);
  const aging = computeAging(entries);
  const applications = new Map<string, number>();
  for (const entry of entries) {
    if (entry.application_source_id) applications.set(entry.application_source_id, (applications.get(entry.application_source_id) ?? 0) + toCentavos(entry.amount));
  }

  async function save(body: { credit_limit: number | null } | { apply_from: string; amount: number }) {
    const payment = "apply_from" in body;
    setBusy(true);
    try {
      const response = await fetch(`/api/customers/${customerId}${payment ? "/payments" : ""}`, {
        method: payment ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Unable to save the change.");
      const msg = payment ? "Credit applied." : "Credit limit saved.";
      setStatus(msg);
      toast.success(msg);
      if (payment && Number(result.balance ?? 1) <= 0) {
        router.push("/customers");
      }
      router.refresh();
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unable to save the change.";
      setStatus(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  function saveLimit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPendingAction({ credit_limit: limit === "" ? null : Number(limit) });
  }

  return <section aria-label="Credit settings" className="space-y-4 rounded-sheet border border-rule bg-sheet p-4">
    {aging.averageDaysToSettle !== null && <p>Average time to settle: <strong>{aging.averageDaysToSettle.toFixed(1)} days</strong></p>}
    <form onSubmit={saveLimit} className="flex flex-wrap items-end gap-2">
      <label className="grid flex-1 gap-1">Credit limit (₱)
        <input type="number" step="0.01" min="0" max="99999999.99" placeholder="500.00" value={limit}
          onChange={(event) => setLimit(event.target.value)} className="min-h-12 w-full rounded-row border border-rule px-3" />
      </label>
      <button disabled={busy} className="min-h-12 rounded-row bg-ink px-3 font-bold text-sheet cursor-pointer">Save limit</button>
    </form>
    {entries.map((entry) => {
      const held = toCentavos(entry.unapplied_amount ?? 0) - (applications.get(entry.id) ?? 0);
      if (held <= 0) return null;
      const available = Math.min(held, aging.totalCentavos);
      return <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2">
        <span>Unapplied credit <strong>₱{toPesos(held).toFixed(2)}</strong></span>
        {available > 0 && <button type="button" disabled={busy} className="min-h-12 px-2 font-bold text-ink underline cursor-pointer"
          onClick={() => setPendingAction({ apply_from: entry.id, amount: toPesos(available) })}>Apply ₱{toPesos(available).toFixed(2)}</button>}
      </div>;
    })}
    {status && <p role="status">{status}</p>}

    <ConfirmActionModal
      isOpen={pendingAction !== null}
      title={pendingAction && "apply_from" in pendingAction ? "Apply Unapplied Credit?" : "Save Credit Limit?"}
      message={
        pendingAction && "apply_from" in pendingAction
          ? `Are you sure you want to apply ₱${pendingAction.amount.toFixed(2)} from unapplied credit to this customer's balance?`
          : pendingAction && pendingAction.credit_limit !== null
          ? `Are you sure you want to set this customer's credit limit to ₱${pendingAction.credit_limit.toFixed(2)}?`
          : "Are you sure you want to clear this customer's credit limit?"
      }
      confirmLabel="Yes, Save"
      busy={busy}
      onCancel={() => setPendingAction(null)}
      onConfirm={() => {
        if (!pendingAction) return;
        const action = pendingAction;
        setPendingAction(null);
        void save(action);
      }}
    />
  </section>;
}
