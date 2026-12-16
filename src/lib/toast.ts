export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  createdAt: number;
}

const MAX_TOASTS = 4;
const DEDUPE_MS = 1000;
const DURATION_MS: Record<ToastVariant, number> = {
  success: 4000,
  info: 4000,
  warning: 6000,
  error: 6000,
};

let toasts: ToastItem[] = [];
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function emit() {
  for (const listener of listeners) listener();
}

export function getToastSnapshot(): ToastItem[] {
  return toasts;
}

const SERVER_SNAPSHOT: ToastItem[] = [];
export function getServerToastSnapshot(): ToastItem[] {
  return SERVER_SNAPSHOT;
}

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function addToast(variant: ToastVariant, message: string): string {
  const clean = message.trim();
  if (!clean) return "";
  const now = Date.now();
  const dupe = toasts.find(
    (t) => t.variant === variant && t.message === clean && now - t.createdAt < DEDUPE_MS
  );
  if (dupe) return dupe.id;

  const id = `toast-${now}-${Math.random().toString(36).slice(2, 7)}`;
  const next = [...toasts, { id, variant, message: clean, createdAt: now }];
  while (next.length > MAX_TOASTS) {
    const removed = next.shift();
    if (removed) {
      const t = timers.get(removed.id);
      if (t) clearTimeout(t);
      timers.delete(removed.id);
    }
  }
  toasts = next;

  const handle = setTimeout(() => dismissToast(id), DURATION_MS[variant]);
  timers.set(id, handle);
  emit();
  return id;
}

export function dismissToast(id: string): void {
  const t = timers.get(id);
  if (t) {
    clearTimeout(t);
    timers.delete(id);
  }
  const filtered = toasts.filter((item) => item.id !== id);
  if (filtered.length !== toasts.length) {
    toasts = filtered;
    emit();
  }
}

export function clearToasts(): void {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  if (toasts.length > 0) {
    toasts = [];
    emit();
  }
}

export const toast = {
  success: (message: string) => addToast("success", message),
  error: (message: string) => addToast("error", message),
  warning: (message: string) => addToast("warning", message),
  info: (message: string) => addToast("info", message),
  dismiss: dismissToast,
  clear: clearToasts,
};
