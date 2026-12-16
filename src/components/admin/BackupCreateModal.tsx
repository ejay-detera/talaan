"use client";

import React, { useState } from "react";
import { DatabaseBackup, Eye, EyeOff, Lock, X } from "lucide-react";
import { useLockBodyScroll } from "@/hooks/useLockBodyScroll";
import { toast } from "@/lib/toast";

interface BackupCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (filename: string) => void;
}

export function BackupCreateModal({
  isOpen,
  onClose,
  onCreated,
}: BackupCreateModalProps) {
  const [backupType, setBackupType] = useState<"auto" | "full" | "differential">("auto");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useLockBodyScroll(isOpen);

  if (!isOpen) return null;

  const handleClose = () => {
    setPassword("");
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError("Enter your administrator password to continue.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/backups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, type: backupType }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = json?.error?.message || "Backup creation failed. Please retry.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setPassword("");
      setError(null);
      const name = json?.filename || "encrypted backup";
      toast.success(`Encrypted backup created: ${name}`);
      onCreated(name);
    } catch {
      const msg = "Network error while creating encrypted backup.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-create-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-pencil/60 px-4 overflow-hidden"
    >
      <div className="w-full max-w-md rounded-sheet bg-sheet border border-rule shadow-paper-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-ink shrink-0" aria-hidden="true" />
            <h2 id="backup-create-title" className="font-display font-bold text-lg text-pencil">
              Create Encrypted Backup
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close backup modal"
            className="inline-flex items-center justify-center min-w-[48px] min-h-[48px] -m-2 rounded-row text-muted hover:bg-paper cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <p className="text-sm text-muted">
          Packages all database tables and encrypted notebook images into a verified AES-256-GCM (.talaan.enc) archive in private storage.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="backup-type-select" className="block text-xs font-bold uppercase tracking-wide text-muted">
              Backup Mode
            </label>
            <select
              id="backup-type-select"
              value={backupType}
              onChange={(e) => setBackupType(e.target.value as "auto" | "full" | "differential")}
              className="w-full min-h-[48px] px-3 rounded-row border border-rule bg-sheet text-sm font-semibold text-pencil focus:outline-none focus:border-ink"
            >
              <option value="auto">Auto (Full if monthly baseline missing, else Differential)</option>
              <option value="full">Full Baseline Archive</option>
              <option value="differential">Differential Archive</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="backup-create-password" className="block text-xs font-bold uppercase tracking-wide text-muted">
              Administrator Password
            </label>
            <div className="relative">
              <input
                id="backup-create-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="Enter your password"
                className="w-full min-h-[48px] pl-3.5 pr-12 rounded-row border border-rule bg-sheet text-sm text-pencil focus:outline-none focus:border-ink"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-0 top-0 h-full min-w-[48px] inline-flex items-center justify-center text-muted hover:text-pencil cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-margin bg-paper border border-margin rounded-row px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[48px] px-4 rounded-row border border-rule bg-sheet text-sm font-semibold text-pencil hover:bg-paper cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 min-h-[48px] px-5 rounded-row bg-ink text-sheet text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              <DatabaseBackup className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? "Backing up..." : "Run Backup Now"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
