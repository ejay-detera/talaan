import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import type { ReviewEntry } from "@/types/ledger";

interface Overpayment { row: number; unapplied_amount: number }

export function useConfirmLedgerPage(pageId: string, clearDraft: () => void) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [review, setReview] = useState<{ snapshot: string; amounts: Record<number, number> } | null>(null);

  async function confirm(entries: ReviewEntry[], writtenTotal: number | null) {
    const snapshot = JSON.stringify(entries);
    const amounts = review?.snapshot === snapshot ? review.amounts : {};
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/pages/${pageId}/confirm`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ written_total: writtenTotal, entries: entries.map((entry, index) => ({
          ...entry, new_customer_name: entry.customer_id ? null : (entry.extracted_customer_name || entry.customer_name || null),
          unapplied_amount: amounts[index],
        })) }),
      });
      if (!res.ok) {
        const { error } = await res.json();
        if (error?.code === "OVERPAYMENT_REVIEW") {
          const excess: Overpayment = error;
          setReview({ snapshot, amounts: { ...amounts, [excess.row]: excess.unapplied_amount } });
          const paid = entries[excess.row].amount - excess.unapplied_amount;
          const msg = `Row ${excess.row + 2} applies ₱${paid.toFixed(2)} and holds ₱${excess.unapplied_amount.toFixed(2)} as unapplied credit. Review the split, then confirm again to save.`;
          setSubmitError(msg);
          toast.warning(msg);
        } else {
          const msg = error?.message || "Failed to confirm page.";
          setSubmitError(msg);
          toast.error(msg);
        }
        return;
      }
      clearDraft();
      toast.success("Page confirmed and saved to ledger.");
      router.push("/dashboard");
      router.refresh();
    } catch {
      const msg = "Network error while confirming. Please try again.";
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return { confirm, submitting, submitError, clearSubmitError: () => setSubmitError(null) };
}
