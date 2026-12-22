"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import { X, Phone, Mail, Loader2, AlertCircle, Check } from "lucide-react";
import { useLockBodyScroll } from "@/hooks/useLockBodyScroll";
import { ConfirmActionModal } from "@/components/shared/ConfirmActionModal";
import { toast } from "@/lib/toast";

interface CustomerPhoneModalProps {
  field?: "email" | "phone";
  isOpen: boolean;
  onClose: () => void;
  customerId: string;
  customerName: string;
  initialPhone?: string | null;
  onSuccess: (savedPhone: string) => void;
  title?: string;
  description?: string;
}


export function CustomerPhoneModal(props: CustomerPhoneModalProps) {
  if (!props.isOpen) return null;
  return <CustomerPhoneModalDialog {...props} />;
}

function CustomerPhoneModalDialog({
  field = "phone",
  onClose,
  customerId,
  customerName,
  initialPhone,
  onSuccess,
  title = "Add Phone Number",
  description = "Save a Philippine mobile number to send direct SMS reminders.",
}: CustomerPhoneModalProps) {
  const [phone, setPhone] = useState(initialPhone || "");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingValue, setPendingValue] = useState<string | null>(null);

  useLockBodyScroll(true);

  async function executeSave(cleaned: string) {
    setIsSaving(true);
    try {
      const res = await fetch(`/api/customers/${customerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: cleaned || null }),
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = data?.error?.message || "Failed to update contact.";
        setError(msg);
        toast.error(msg);
        setPendingValue(null);
        return;
      }

      toast.success(
        field === "email"
          ? cleaned
            ? `Saved email for ${customerName}.`
            : `Removed email for ${customerName}.`
          : `Saved phone number for ${customerName}.`
      );
      setPendingValue(null);
      onSuccess(data.customer[`${field}_optional`] ?? "");
      onClose();
    } catch {
      const msg = "Network error updating contact. Please retry.";
      setError(msg);
      toast.error(msg);
      setPendingValue(null);
    } finally {
      setIsSaving(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleaned = phone.trim();

    if (!cleaned && field === "phone") {
      setError("Please enter a valid mobile number.");
      return;
    }

    setPendingValue(cleaned);
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="phone-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-pencil/60 animate-in fade-in duration-150 select-none overflow-hidden"
    >
      <div className="relative w-full max-w-md bg-[#FFFEF8] rounded-row border border-rule border-l-4 border-l-margin shadow-paper-lg overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header Strip with Binder Holes */}
        <div className="px-5 py-4 border-b border-rule bg-[#FBFDF6]/90 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1" aria-hidden="true">
              <span className="w-2 h-2 rounded-full bg-paper border border-[#C5D0B4]" />
              <span className="w-2 h-2 rounded-full bg-paper border border-[#C5D0B4]" />
              <span className="w-2 h-2 rounded-full bg-paper border border-[#C5D0B4]" />
            </div>
            <h2
              id="phone-modal-title"
              className="font-display font-bold text-base sm:text-lg text-pencil tracking-tight"
            >
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-paper text-muted hover:text-pencil flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Form Content */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          <div>
            <p className="text-xs text-muted font-sans leading-relaxed">
              {description} Customer:{" "}
              <strong className="text-pencil font-semibold">{customerName}</strong>
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-row bg-[#FDF2F2] border border-margin text-margin text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="customer-phone-input"
              className="block text-xs font-semibold text-pencil font-sans"
            >
              {field === "email" ? "Email address" : "Mobile phone number"}
            </label>
            <div className="relative">
              {field === "email" ? (
                <Mail className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              ) : (
                <Phone className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              )}
              <input
                id="customer-phone-input"
                type={field === "email" ? "email" : "tel"}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={field === "email" ? undefined : "09171234567"}
                autoFocus
                required={field === "phone"}
                className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 bg-sheet border border-rule rounded-row text-sm text-pencil font-sans placeholder:text-muted focus:border-ink focus:ring-1 focus:ring-ink outline-none transition-all tabular-nums"
              />
            </div>
            {field === "phone" && <p className="text-sm text-muted">Accepted formats are 09171234567 and +639171234567.</p>}
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="min-h-[44px] px-4 rounded-row border border-rule bg-sheet hover:bg-paper text-xs font-bold text-pencil cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] px-5 rounded-row bg-ink hover:bg-ink/90 active:scale-[0.98] text-xs font-bold text-sheet flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>{field === "email" ? "Save Email" : "Save Phone"}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      <ConfirmActionModal
        isOpen={pendingValue !== null}
        title={
          field === "email"
            ? pendingValue
              ? "Save Customer Email?"
              : "Remove Customer Email?"
            : "Save Phone Number?"
        }
        message={
          field === "email"
            ? pendingValue
              ? `Are you sure you want to save "${pendingValue}" as the email for ${customerName}?`
              : `Are you sure you want to clear the saved email address for ${customerName}?`
            : `Are you sure you want to save "${pendingValue}" as the mobile number for ${customerName}?`
        }
        confirmLabel={pendingValue === "" && field === "email" ? "Yes, Remove Email" : "Yes, Save"}
        variant={pendingValue === "" && field === "email" ? "danger" : "default"}
        busy={isSaving}
        onCancel={() => setPendingValue(null)}
        onConfirm={() => {
          if (pendingValue !== null) void executeSave(pendingValue);
        }}
      />
    </div>,
    document.body
  );
}
