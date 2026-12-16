"use client";

import React, { useState } from "react";
import { Download, Eye, EyeOff, Lock, X } from "lucide-react";
import { useLockBodyScroll } from "@/hooks/useLockBodyScroll";
import { toast } from "@/lib/toast";

interface BackupDownloadModalProps {
  filename: string | null;
  onClose: () => void;
}

export function BackupDownloadModal({ filename, onClose }: BackupDownloadModalProps) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useLockBodyScroll(Boolean(filename));

  if (!filename) return null;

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
      const res = await fetch(
        `/api/admin/backups/${encodeURIComponent(filename)}/download`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        }
      );

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        const msg = errJson?.error?.message || "Verification failed. Please retry.";
        setError(msg);
        toast.error(msg);
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded encrypted backup ${filename}`);
      handleClose();
    } catch {
      const msg = "Network error while downloading archive.";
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
      aria-labelledby="backup-download-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-pencil/60 px-4 overflow-hidden"
    >
      <div className="w-full max-w-md rounded-sheet bg-sheet border border-rule shadow-paper-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-ink shrink-0" aria-hidden="true" />
            <h2 id="backup-download-title" className="font-display font-bold text-lg text-pencil">
              Confirm Admin Password
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close download modal"
            className="inline-flex items-center justify-center min-w-[48px] min-h-[48px] -m-2 rounded-row text-muted hover:bg-paper cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <p className="text-sm text-muted">
          Archive <span className="font-semibold text-pencil break-all">{filename}</span> stays encrypted with AES-256-GCM (TLBK). Re-enter your password to download.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1 text-xs font-semibold text-muted">
            <span>Administrator Password</span>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                autoFocus
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[48px] pl-3 pr-12 rounded-row border border-rule bg-sheet text-sm text-pencil"
                placeholder="Enter password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-0 top-0 min-w-[48px] min-h-[48px] inline-flex items-center justify-center text-muted hover:text-pencil cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </label>

          {error && (
            <p role="alert" className="text-sm font-semibold text-margin">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[48px] px-4 rounded-row border border-rule bg-paper text-sm font-semibold text-pencil hover:bg-rule/40 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 min-h-[48px] px-5 rounded-row bg-ink text-sheet text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? "Verifying..." : "Verify & Download"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
