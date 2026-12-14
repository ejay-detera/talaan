"use client";

import React, { useState } from "react";
import { CalendarClock, DatabaseBackup, Download, HardDrive, ShieldCheck } from "lucide-react";
import type { BackupArchiveItem, SystemBackupsSummary } from "@/services/admin/backups";
import { BackupDownloadModal } from "@/components/admin/BackupDownloadModal";
import { BackupCreateModal } from "@/components/admin/BackupCreateModal";

function formatPht(iso: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "long",
    timeStyle: "medium",
    timeZone: "Asia/Manila",
  }).format(new Date(iso));
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "Size unavailable";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupsPanel({
  summary,
  onBackupCreated,
}: {
  summary: SystemBackupsSummary;
  onBackupCreated?: () => void;
}) {
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<string | null>(null);
  const { latest, backups, lastBackedUpAt } = summary;

  return (
    <div className="space-y-6">
      {createdBanner && (
        <div role="status" className="p-4 rounded-sheet bg-sheet border border-paid/40 text-sm font-semibold text-paid">
          {createdBanner}
        </div>
      )}

      <section className="rounded-sheet bg-sheet border border-rule shadow-paper p-5 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted">
            <CalendarClock className="w-4 h-4 text-ink" aria-hidden="true" />
            <span>Last Backed Up</span>
          </div>
          <p className="font-display font-bold text-xl sm:text-2xl text-pencil tabular-nums">
            {lastBackedUpAt ? `${formatPht(lastBackedUpAt)} PHT` : "No backup recorded yet"}
          </p>
          {latest ? (
            <p className="text-sm text-muted tabular-nums">
              Latest archive: {latest.filename} · {latest.backupType === "full" ? "Monthly Full" : "Daily Differential"} · {formatBytes(latest.bytes)}
            </p>
          ) : (
            <p className="text-sm text-muted">
              Private bucket system-backups holds zero .talaan.enc files yet. Click Backup Now or run npm run backup.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-row border border-ink bg-sheet text-ink text-sm font-semibold hover:bg-paper cursor-pointer"
          >
            <DatabaseBackup className="w-4 h-4" aria-hidden="true" />
            <span>Backup Now</span>
          </button>

          {latest && (
            <button
              type="button"
              onClick={() => setSelectedFile(latest.filename)}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-row bg-ink text-sheet text-sm font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download Latest (.talaan.enc)</span>
            </button>
          )}
        </div>
      </section>

      <section className="rounded-sheet bg-sheet border border-rule shadow-paper overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-rule flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-ink" aria-hidden="true" />
            <h2 className="font-display font-bold text-base text-pencil">
              Retained Archives in system-backups
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-paid">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>AES-256-GCM (TLBK) · Password Required</span>
          </span>
        </div>

        {backups.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">
            No encrypted backup archives available for download.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-rule bg-paper text-xs font-bold uppercase tracking-wide text-muted">
                  <th className="py-3 px-4">Created (PHT)</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Archive Filename</th>
                  <th className="py-3 px-4 text-right">Size</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule text-sm">
                {backups.map((item: BackupArchiveItem) => (
                  <tr key={item.filename} className="paper-row">
                    <td className="py-3 px-4 whitespace-nowrap tabular-nums text-xs text-muted">
                      {formatPht(item.createdAtIso)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-pencil capitalize">
                      {item.backupType}
                    </td>
                    <td className="py-3 px-4 text-xs text-pencil tabular-nums break-all">
                      {item.filename}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums text-xs text-muted">
                      {formatBytes(item.bytes)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedFile(item.filename)}
                        className="inline-flex items-center gap-1.5 min-h-[48px] px-3 rounded-row border border-rule bg-sheet text-xs font-semibold text-ink hover:bg-paper cursor-pointer"
                      >
                        <Download className="w-4 h-4" aria-hidden="true" />
                        <span>Download</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <BackupDownloadModal
        filename={selectedFile}
        onClose={() => setSelectedFile(null)}
      />

      <BackupCreateModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(filename) => {
          setCreateOpen(false);
          setCreatedBanner(`Encrypted backup created and verified: ${filename}`);
          onBackupCreated?.();
        }}
      />
    </div>
  );
}
