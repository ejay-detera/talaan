import Link from "next/link";
import { connection } from "next/server";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  FileText,
  HardDriveDownload,
  Lock,
} from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBackupFilename } from "@/lib/backup/bundle";

interface OverviewStats {
  configured: boolean;
  storeCount: number;
  confirmedEntryCount: number;
  auditCount: number;
  latestBackupAt: string | null;
  latestBackupType: string | null;
}

async function loadOverviewStats(): Promise<OverviewStats> {
  const hasAdminConfig = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("dummy") &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  if (!hasAdminConfig) {
    return {
      configured: false,
      storeCount: 0,
      confirmedEntryCount: 0,
      auditCount: 0,
      latestBackupAt: null,
      latestBackupType: null,
    };
  }

  try {
    const admin = createAdminClient();
    const [storesRes, entriesRes, auditRes, backupsRes] = await Promise.all([
      admin.from("stores").select("id", { count: "exact", head: true }),
      admin
        .from("entries")
        .select("id", { count: "exact", head: true })
        .eq("confirmed_by_user", true),
      admin.from("audit_logs").select("id", { count: "exact", head: true }),
      admin.storage.from("system-backups").list("", { limit: 200 }),
    ]);

    const parsedBackups = (backupsRes.data ?? [])
      .map((item) => parseBackupFilename(item.name))
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

    const latest = parsedBackups[0] ?? null;

    return {
      configured: true,
      storeCount: storesRes.count ?? 0,
      confirmedEntryCount: entriesRes.count ?? 0,
      auditCount: auditRes.count ?? 0,
      latestBackupAt: latest?.createdAtIso ?? null,
      latestBackupType: latest?.backupType ?? null,
    };
  } catch {
    return {
      configured: false,
      storeCount: 0,
      confirmedEntryCount: 0,
      auditCount: 0,
      latestBackupAt: null,
      latestBackupType: null,
    };
  }
}

function formatPhtTimestamp(iso: string | null): string {
  if (!iso) return "No backup yet";
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Manila",
  }).format(new Date(iso));
}

export default async function AdminOverviewPage() {
  await connection();
  const stats = await loadOverviewStats();

  const sections = [
    {
      title: "Audit Logs",
      description:
        "Inspect append-only security, ledger confirmation, SMS/email, and backup audit events.",
      href: "/admin/audit-logs",
      meta: `${stats.auditCount} recorded events`,
      icon: FileText,
    },
    {
      title: "Encrypted Backups",
      description:
        "Check the latest backup date and download raw .talaan.enc archives with password verification.",
      href: "/admin/backups",
      meta: stats.latestBackupAt
        ? `Last backed up: ${formatPhtTimestamp(stats.latestBackupAt)} PHT`
        : "No backup archive uploaded yet",
      icon: HardDriveDownload,
    },
    {
      title: "All User Ledgers (Read-Only)",
      description:
        "Browse every store in Talaan and open any store's confirmed notebook entries and customer balances without edit access.",
      href: "/admin/stores",
      meta: `${stats.storeCount} stores · ${stats.confirmedEntryCount} confirmed entries`,
      icon: BookOpen,
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-pencil tracking-tight">
            System Administration Ledger
          </h1>
          <p className="text-sm text-muted">
            Oversight console for audit telemetry, encrypted system backups, and read-only store inspection.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 self-start px-3 py-1.5 rounded-row border border-rule bg-sheet text-xs font-semibold text-pencil">
          <Lock className="w-3.5 h-3.5 text-ink" aria-hidden="true" />
          <span>Strict Read-Only Oversight</span>
        </div>
      </header>

      {!stats.configured && (
        <div
          role="status"
          className="p-4 rounded-row border border-margin bg-sheet flex items-start gap-3 text-sm text-pencil"
        >
          <AlertTriangle className="w-5 h-5 text-margin shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">Server service-role key is not configured in this environment.</p>
            <p className="text-muted">
              Set SUPABASE_SERVICE_ROLE_KEY on the server to load cross-store counts, audit logs, and system backups.
            </p>
          </div>
        </div>
      )}

      <section
        aria-label="System Snapshot"
        className="rounded-sheet bg-sheet border border-rule shadow-paper overflow-hidden"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-rule border-b border-rule">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-semibold text-muted">Stores</p>
            <p className="mt-1 text-2xl font-bold text-pencil tabular-nums">
              {stats.storeCount}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-semibold text-muted">Confirmed Entries</p>
            <p className="mt-1 text-2xl font-bold text-pencil tabular-nums">
              {stats.confirmedEntryCount}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-semibold text-muted">Audit Events</p>
            <p className="mt-1 text-2xl font-bold text-pencil tabular-nums">
              {stats.auditCount}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-semibold text-muted">Last Backed Up</p>
            <p className="mt-1 text-sm font-bold text-pencil tabular-nums">
              {formatPhtTimestamp(stats.latestBackupAt)}
            </p>
            {stats.latestBackupType && (
              <p className="mt-0.5 text-xs text-muted capitalize">
                {stats.latestBackupType} archive
              </p>
            )}
          </div>
        </div>

        <ul className="divide-y divide-rule">
          {sections.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="paper-row flex items-center justify-between gap-4 p-4 sm:px-6 min-h-[64px]"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Icon className="w-5 h-5 text-ink shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-base font-bold text-pencil">{item.title}</p>
                      <p className="text-sm text-muted">{item.description}</p>
                      <p className="text-xs font-semibold text-ink tabular-nums pt-0.5">
                        {item.meta}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 text-ink shrink-0" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
