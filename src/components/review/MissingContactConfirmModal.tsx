"use client";

import { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useLockBodyScroll } from "@/hooks/useLockBodyScroll";

export interface MissingContactCustomer {
  name: string;
  missingPhone: boolean;
  missingEmail: boolean;
}

interface MissingContactConfirmModalProps {
  isOpen: boolean;
  customers: MissingContactCustomer[];
  isSubmitting: boolean;
  onClose: () => void;
  onConfirmAnyway: () => void;
}

export function MissingContactConfirmModal({
  isOpen,
  customers,
  isSubmitting,
  onClose,
  onConfirmAnyway,
}: MissingContactConfirmModalProps) {
  useLockBodyScroll(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const preview = customers.slice(0, 5);
  const remaining = customers.length - preview.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pencil/45 p-4 overflow-hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="missing-contact-modal-title"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-sheet border border-rule bg-sheet shadow-paper-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-rule bg-marker/25 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" aria-hidden="true" />
            <div>
              <h2 id="missing-contact-modal-title" className="font-display text-lg font-extrabold text-pencil">
                Missing Customer Contacts
              </h2>
              <p className="mt-0.5 text-xs text-pencil">
                Some accounts on this page have no email or SMS saved yet. Reminders cannot be sent without them.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close warning modal"
            className="flex min-h-12 min-w-12 items-center justify-center rounded-row text-muted hover:bg-sheet hover:text-pencil"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4">
          <ul className="divide-y divide-rule rounded-row border border-rule bg-paper">
            {preview.map((cust) => {
              const missingParts = [
                cust.missingEmail ? "No email" : null,
                cust.missingPhone ? "No SMS" : null,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <li key={cust.name} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <span className="truncate font-bold text-pencil">{cust.name}</span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-row bg-marker/45 px-2 py-0.5 text-xs font-bold text-[#744210]">
                    <AlertTriangle className="h-3.5 w-3.5 text-[#B45309]" aria-hidden="true" />
                    {missingParts}
                  </span>
                </li>
              );
            })}
          </ul>

          {remaining > 0 && (
            <p className="text-xs font-semibold text-muted">
              And {remaining} more customer {remaining === 1 ? "account" : "accounts"} without complete contacts.
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-12 rounded-row border border-rule bg-sheet px-4 text-sm font-bold text-pencil hover:bg-paper"
            >
              Go Back &amp; Add
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onConfirmAnyway}
              className="min-h-12 rounded-row bg-ink px-5 text-sm font-bold text-sheet hover:bg-ink-hover disabled:opacity-60"
            >
              {isSubmitting ? "Saving..." : "Confirm Anyway"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
