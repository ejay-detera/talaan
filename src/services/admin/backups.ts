import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { parseBackupFilename, type ParsedBackupFilename } from "@/lib/backup/bundle";
import { BACKUP_BUCKET } from "@/lib/backup/service";

export interface BackupArchiveItem {
  filename: string;
  backupType: ParsedBackupFilename["backupType"];
  monthKey: string;
  createdAtIso: string;
  idPrefix: string;
  bytes: number | null;
}

export interface SystemBackupsSummary {
  lastBackedUpAt: string | null;
  latest: BackupArchiveItem | null;
  backups: BackupArchiveItem[];
}

export async function listSystemBackups(
  admin: SupabaseClient<Database>
): Promise<SystemBackupsSummary> {
  const { data, error } = await admin.storage
    .from(BACKUP_BUCKET)
    .list("", { limit: 500 });

  if (error) {
    throw new Error(`Failed listing backups: ${error.message}`);
  }

  const backups: BackupArchiveItem[] = [];
  for (const obj of data ?? []) {
    const parsed = parseBackupFilename(obj.name);
    if (!parsed) continue;
    const rawSize = (obj.metadata as { size?: unknown } | null)?.size;
    backups.push({
      filename: parsed.name,
      backupType: parsed.backupType,
      monthKey: parsed.monthKey,
      createdAtIso: parsed.createdAtIso,
      idPrefix: parsed.idPrefix,
      bytes: typeof rawSize === "number" ? rawSize : null,
    });
  }

  backups.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  const latest = backups[0] ?? null;

  return {
    lastBackedUpAt: latest?.createdAtIso ?? null,
    latest,
    backups,
  };
}

export async function downloadSystemBackup(
  admin: SupabaseClient<Database>,
  filename: string
): Promise<Buffer> {
  const parsed = parseBackupFilename(filename);
  if (!parsed) {
    throw new Error("Invalid backup filename.");
  }

  const { data, error } = await admin.storage
    .from(BACKUP_BUCKET)
    .download(parsed.name);

  if (error || !data) {
    throw new Error(`Backup archive not found: ${parsed.name}`);
  }

  return Buffer.from(await data.arrayBuffer());
}
