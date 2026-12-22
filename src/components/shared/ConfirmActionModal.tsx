"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, AlertTriangle, Loader2, ShieldCheck, X } from "lucide-react";
import { useLockBodyScroll } from "@/hooks/useLockBodyScroll";

export interface ConfirmNoticeItem {
  id: string;
  text: string;
  badge?: string;
  tone: "warning" | "danger";
}

interface ConfirmActionModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "warning" | "danger";
  busy?: boolean;
  notices?: ConfirmNoticeItem[];
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmActionModal({
  isOpen,
  title,
  message,
  confirmLabel = "Yes, Continue",
  cancelLabel = "Cancel",
  variant = "default",
  busy = false,
  notices = [],
  onConfirm,
  onCancel,
}: ConfirmActionModalProps) {
  useLockBodyScroll(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, busy, onCancel]);

  if (!isOpen || typeof document === "undefined") return null;

  const isDanger = variant === "danger";
  const isWarning = variant === "warning";
  const HeaderIcon = isDanger ? AlertCircle : isWarning ? AlertTriangle : ShieldCheck;
  const headerTone = isDanger
    ? "bg-[#FFF5F5] text-margin"
    : isWarning
    ? "bg-[#FFFBEB] text-[#B45309]"
    : "bg-paper text-ink";
  const confirmButtonTone = isDanger
    ? "bg-margin hover:bg-margin/90 text-sheet"
    : "bg-ink hover:bg-ink/90 text-sheet";

  const preview = notices.slice(0, 5);
  const remaining = notices.length - preview.length;

  return createPortal(
    <div
      className="fixed inset-0 z-[55] flex items-center justify-center bg-pencil/50 p-4 overflow-hidden"
      onClick={() => {
        if (!busy) onCancel();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-sheet border border-rule bg-sheet shadow-paper-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`flex items-start justify-between gap-3 border-b border-rule px-5 py-4 ${headerTone}`}>
          <div className="flex items-start gap-2.5">
            <HeaderIcon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <h2 id="confirm-action-title" className="font-display text-lg font-extrabold text-pencil">
                {title}
              </h2>
              <p className="mt-0.5 text-xs font-medium text-muted">{message}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="flex min-h-12 min-w-12 -my-1 -mr-1 items-center justify-center rounded-row text-muted hover:bg-sheet/80 hover:text-pencil disabled:opacity-50 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {preview.length > 0 && (
            <ul className="divide-y divide-rule rounded-row border border-rule bg-paper">
              {preview.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                  <span className="flex items-center gap-2 min-w-0 font-bold text-pencil">
                    {item.tone === "danger" ? (
                      <AlertCircle className="h-4 w-4 shrink-0 text-margin" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                    )}
                    <span className="truncate">{item.text}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`shrink-0 rounded-row px-2 py-0.5 font-bold tabular-nums ${
                        item.tone === "danger"
                          ? "bg-[#FFF5F5] border border-margin/40 text-margin"
                          : "bg-marker/45 border border-marker text-[#744210]"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}

          {remaining > 0 && (
            <p className="text-xs font-semibold text-muted">
              And {remaining} more {remaining === 1 ? "notice" : "notices"}.
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="min-h-12 rounded-row border border-rule bg-sheet px-4 text-sm font-bold text-pencil hover:bg-paper disabled:opacity-50 cursor-pointer"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className={`min-h-12 inline-flex items-center justify-center gap-2 rounded-row px-5 text-sm font-bold disabled:opacity-60 cursor-pointer ${confirmButtonTone}`}
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Processing...</span>
                </>
              ) : (
                <span>{confirmLabel}</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
