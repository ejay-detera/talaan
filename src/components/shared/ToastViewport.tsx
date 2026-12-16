"use client";

import { useSyncExternalStore } from "react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import {
  dismissToast,
  getServerToastSnapshot,
  getToastSnapshot,
  subscribeToasts,
  type ToastVariant,
} from "@/lib/toast";

const VARIANT_STYLES: Record<
  ToastVariant,
  { border: string; surface: string; iconColor: string; label: string; Icon: typeof Info }
> = {
  success: {
    border: "border-l-paid border-rule",
    surface: "bg-sheet",
    iconColor: "text-paid",
    label: "Saved",
    Icon: CheckCircle2,
  },
  error: {
    border: "border-l-margin border-margin/40",
    surface: "bg-[#FFF5F5]",
    iconColor: "text-margin",
    label: "Error",
    Icon: AlertCircle,
  },
  warning: {
    border: "border-l-marker border-marker",
    surface: "bg-[#FFFBEB]",
    iconColor: "text-[#B45309]",
    label: "Warning",
    Icon: AlertTriangle,
  },
  info: {
    border: "border-l-ink border-rule",
    surface: "bg-sheet",
    iconColor: "text-ink",
    label: "Info",
    Icon: Info,
  },
};

export function ToastViewport() {
  const items = useSyncExternalStore(
    subscribeToasts,
    getToastSnapshot,
    getServerToastSnapshot
  );
  const [listRef] = useAutoAnimate<HTMLDivElement>();

  return (
    <div
      ref={listRef}
      aria-live="polite"
      aria-label="Notifications"
      className="fixed top-16 left-3 right-3 sm:top-5 sm:right-5 sm:left-auto z-[60] flex flex-col gap-2 sm:w-full sm:max-w-sm pointer-events-none print:hidden"
    >
      {items.map((item) => {
        const cfg = VARIANT_STYLES[item.variant];
        const Icon = cfg.Icon;
        const isAlert = item.variant === "error" || item.variant === "warning";

        return (
          <div
            key={item.id}
            role={isAlert ? "alert" : "status"}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-sheet border border-l-4 ${cfg.border} ${cfg.surface} px-3.5 py-3 shadow-paper-lg`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${cfg.iconColor}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className={`text-[11px] font-extrabold uppercase tracking-wider ${cfg.iconColor}`}>
                {cfg.label}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-pencil break-words">
                {item.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              aria-label="Dismiss notification"
              className="flex min-h-12 min-w-12 -my-2 -mr-2 items-center justify-center rounded-row text-muted hover:bg-paper hover:text-pencil cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
