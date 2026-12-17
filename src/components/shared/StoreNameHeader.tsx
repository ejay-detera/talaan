"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Check, X, Loader2 } from "lucide-react";
import { stripStoreSuffix } from "@/lib/ledger/formatters";
import { ConfirmActionModal } from "@/components/shared/ConfirmActionModal";
import { toast } from "@/lib/toast";

interface StoreNameHeaderProps {
  storeId?: string;
  storeName: string;
  subtitle: string;
}

export function StoreNameHeader({
  storeId,
  storeName,
  subtitle,
}: StoreNameHeaderProps) {
  const router = useRouter();
  const [nameOverride, setNameOverride] = useState<{
    baseStoreId?: string;
    baseName: string;
    value: string;
  } | null>(null);
  const currentName =
    nameOverride &&
    nameOverride.baseStoreId === storeId &&
    nameOverride.baseName === storeName
      ? nameOverride.value
      : storeName;
  const [editing, setEditing] = useState(false);
  const [prefix, setPrefix] = useState(() => stripStoreSuffix(storeName));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingName, setPendingName] = useState<string | null>(null);

  function startEdit() {
    setPrefix(stripStoreSuffix(currentName));
    setError(null);
    setEditing(true);
  }

  function cancelEdit() {
    setError(null);
    setPendingName(null);
    setEditing(false);
  }

  async function executeSave(cleaned: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/store", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleaned,
          ...(storeId ? { store_id: storeId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data?.error?.message || "Unable to save store name.";
        setError(msg);
        toast.error(msg);
        setPendingName(null);
        return;
      }
      setNameOverride({
        baseStoreId: storeId,
        baseName: storeName,
        value: data.store.name,
      });
      setPendingName(null);
      setEditing(false);
      toast.success(`Store renamed to ${data.store.name}.`);
      router.refresh();
    } catch {
      const msg = "Network error saving store name.";
      setError(msg);
      toast.error(msg);
      setPendingName(null);
    } finally {
      setSaving(false);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = stripStoreSuffix(prefix);
    if (!cleaned) {
      const msg = "Enter a store name before Store.";
      setError(msg);
      toast.error(msg);
      return;
    }
    setPendingName(cleaned);
  }

  return (
    <header className="space-y-1.5 select-none">
      {editing ? (
        <form onSubmit={handleSave} className="space-y-2 max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-stretch flex-1 min-w-[220px] rounded-row border border-rule bg-sheet overflow-hidden focus-within:ring-2 focus-within:ring-ink">
              <input
                type="text"
                aria-label="Store name"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") cancelEdit();
                }}
                maxLength={80}
                autoFocus
                disabled={saving}
                placeholder="Aling Nena's Sari-Sari"
                className="flex-1 min-h-[48px] px-3 bg-transparent font-display font-bold text-lg sm:text-xl text-pencil focus:outline-none"
              />
              <span className="inline-flex items-center px-3 bg-paper border-l border-rule font-display font-bold text-base sm:text-lg text-muted">
                Store
              </span>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 min-h-[48px] px-4 rounded-row bg-ink hover:bg-ink/90 text-sheet text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{saving ? "Saving..." : "Save"}</span>
            </button>

            <button
              type="button"
              onClick={cancelEdit}
              disabled={saving}
              aria-label="Cancel store name edit"
              className="inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-row border border-rule bg-sheet text-muted hover:text-pencil hover:bg-paper cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          {error && (
            <p role="alert" className="text-xs font-semibold text-margin">
              {error}
            </p>
          )}
        </form>
      ) : (
        <div className="flex items-center gap-2">
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-pencil tracking-tight">
            {currentName}
          </h1>
          <button
            type="button"
            onClick={startEdit}
            aria-label="Edit store name"
            title="Edit store name"
            className="inline-flex items-center justify-center min-w-[48px] min-h-[48px] -my-2 rounded-row text-muted hover:text-ink hover:bg-sheet/80 transition-colors cursor-pointer"
          >
            <Pencil className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <p className="text-xs sm:text-sm text-muted font-sans font-medium">
        {subtitle}
      </p>

      <ConfirmActionModal
        isOpen={Boolean(pendingName)}
        title="Rename Store?"
        message={
          pendingName
            ? `Are you sure you want to rename your store to "${pendingName} Store"?`
            : ""
        }
        confirmLabel="Yes, Save Store Name"
        busy={saving}
        onCancel={() => setPendingName(null)}
        onConfirm={() => {
          if (pendingName) void executeSave(pendingName);
        }}
      />
    </header>
  );
}
