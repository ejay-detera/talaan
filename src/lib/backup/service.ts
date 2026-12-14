/**
 * System Backup, Differential Chain Planning, Retention Pruning & Restore Service (SAM Phase 2)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { recordAuditEvent } from "@/lib/security/audit";
import {
  computeLedgerChecksum,
  packEncryptedBackup,
  parseBackupFilename,
  unpackAndVerifyBackup,
  type ParsedBackupFilename,
} from "./bundle";
import {
  BackupTablesSchema,
  type BackupManifest,
  type BackupPayload,
  type BackupTables,
  type BackupType,
  type LedgerChecksum,
} from "./schemas";

export const BACKUP_BUCKET = "system-backups";
export const SOURCE_STORAGE_BUCKET = "notebook-pages";
const PAGE_SIZE = 1000;

export interface BackupPlan {
  backupType: BackupType;
  baseBackupFilename: string | null;
  baseBackupAt: string | null;
}

/**
 * Monthly Full (day 1 or missing current-month baseline) + Daily Differential (days 2-31).
 */
export function resolveBackupPlan(params: {
  existingObjectNames: string[];
  requestedType?: "auto" | BackupType;
  now?: Date;
}): BackupPlan {
  const now = params.now ?? new Date();
  const requested = params.requestedType ?? "auto";

  if (requested === "full" || (requested === "auto" && now.getUTCDate() === 1)) {
    return { backupType: "full", baseBackupFilename: null, baseBackupAt: null };
  }

  const currentMonth = now.toISOString().slice(0, 7);
  const monthlyFulls = params.existingObjectNames
    .map(parseBackupFilename)
    .filter(
      (p): p is ParsedBackupFilename =>
        p !== null && p.backupType === "full" && p.monthKey === currentMonth
    )
    .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

  if (monthlyFulls.length === 0) {
    return { backupType: "full", baseBackupFilename: null, baseBackupAt: null };
  }

  return {
    backupType: "differential",
    baseBackupFilename: monthlyFulls[0].name,
    baseBackupAt: monthlyFulls[0].createdAtIso,
  };
}

/**
 * Chain-aware retention pruning:
 * Keeps at least the latest 2 monthly chains and never deletes a Full baseline
 * while any retained Differential exists in the same monthly chain.
 */
export function selectBackupChainObjectsToPrune(
  objectNames: string[],
  retentionDays = 60,
  now = new Date()
): string[] {
  const parsed = objectNames
    .map(parseBackupFilename)
    .filter((p): p is ParsedBackupFilename => p !== null);

  if (parsed.length === 0) return [];

  const distinctMonths = Array.from(new Set(parsed.map((p) => p.monthKey)))
    .sort()
    .reverse();
  const protectedMonths = new Set(distinctMonths.slice(0, 2));

  const cutoffMs = now.getTime() - retentionDays * 24 * 60 * 60 * 1000;

  return parsed
    .filter((p) => {
      if (protectedMonths.has(p.monthKey)) return false;
      const createdMs = new Date(p.createdAtIso).getTime();
      return !isNaN(createdMs) && createdMs < cutoffMs;
    })
    .map((p) => p.name);
}

async function fetchAllRows<T>(
  admin: SupabaseClient<Database>,
  table: keyof BackupTables,
  primaryKey = "id"
): Promise<T[]> {
  const rows: T[] = [];
  let offset = 0;

  while (true) {
    const query = admin.from(table).select("*").order(primaryKey);
    if (table === "store_items") query.order("normalized_name");
    if (table === "reminder_dispatches") query.order("customer_id");
    const { data, error } = await query.range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Failed exporting table ${table}: ${error.message}`);
    }
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return rows;
}

async function exportAllTables(admin: SupabaseClient<Database>): Promise<BackupTables> {
  const [stores, customers, pages, entries, audit_logs, store_items, entry_costs, reminder_dispatches] =
    await Promise.all([
      fetchAllRows(admin, "stores"),
      fetchAllRows(admin, "customers"),
      fetchAllRows(admin, "pages"),
      fetchAllRows(admin, "entries"),
      fetchAllRows(admin, "audit_logs"),
      fetchAllRows(admin, "store_items", "store_id"),
      fetchAllRows(admin, "entry_costs", "entry_id"),
      fetchAllRows(admin, "reminder_dispatches"),
    ]);

  return BackupTablesSchema.parse({
    stores,
    customers: customers.map((c) => {
      const row = c as Record<string, unknown>;
      return {
        ...row,
        credit_limit: row.credit_limit != null ? Number(row.credit_limit) : null,
      };
    }),
    pages: pages.map((p) => {
      const row = p as Record<string, unknown>;
      return {
        ...row,
        written_total: row.written_total != null ? Number(row.written_total) : null,
        computed_total: Number(row.computed_total),
        latency_ms: row.latency_ms != null ? Number(row.latency_ms) : null,
      };
    }),
    entries: entries.map((e) => {
      const row = e as Record<string, unknown>;
      return {
        ...row,
        quantity: row.quantity != null ? Number(row.quantity) : null,
        unit_price: row.unit_price != null ? Number(row.unit_price) : null,
        amount: Number(row.amount),
        unapplied_amount: row.unapplied_amount != null ? Number(row.unapplied_amount) : null,
        cost_price: row.cost_price != null ? Number(row.cost_price) : null,
        confidence: Number(row.confidence),
      };
    }),
    reminders: [],
    audit_logs,
    store_items: store_items.map((item) => {
      const row = item as Record<string, unknown>;
      return {
        ...row,
        unit_price: Number(row.unit_price),
        cost_price: Number(row.cost_price),
        stock_qty: row.stock_qty != null ? Number(row.stock_qty) : undefined,
      };
    }),
    entry_costs: entry_costs.map((ec) => {
      const row = ec as Record<string, unknown>;
      return {
        ...row,
        cost_price: Number(row.cost_price),
      };
    }),
    reminder_dispatches,
  });
}

async function exportStorageObjects(
  admin: SupabaseClient<Database>,
  tables: BackupTables,
  sinceIso: string | null
): Promise<BackupPayload["storage_objects"]> {
  const objects: BackupPayload["storage_objects"] = [];
  const sinceMs = sinceIso ? new Date(sinceIso).getTime() : null;

  const eligiblePages = tables.pages.filter((page) => {
    if (!page.image_path || page.image_path.startsWith("counter/")) return false;
    if (sinceMs !== null) {
      const pageCreatedMs = new Date(page.created_at).getTime();
      return !isNaN(pageCreatedMs) && pageCreatedMs >= sinceMs;
    }
    return true;
  });

  for (const page of eligiblePages) {
    const { data: blob, error } = await admin.storage
      .from(SOURCE_STORAGE_BUCKET)
      .download(page.image_path);

    if (error || !blob) continue;

    const bytes = Buffer.from(await blob.arrayBuffer());
    objects.push({
      path: page.image_path,
      content_type: blob.type || "application/octet-stream",
      base64_data: bytes.toString("base64"),
    });
  }

  return objects;
}

export interface CreateBackupResult {
  filename: string;
  backupType: BackupType;
  bytes: number;
  verified: boolean;
  manifest: BackupManifest;
  archive: Buffer;
}

export async function createSystemBackup(params: {
  admin: SupabaseClient<Database>;
  requestedType?: "auto" | BackupType;
  includeStorage?: boolean;
  uploadToBucket?: boolean;
  now?: Date;
}): Promise<CreateBackupResult> {
  const now = params.now ?? new Date();
  const includeStorage = params.includeStorage ?? true;
  const uploadToBucket = params.uploadToBucket ?? true;

  const { data: existingList } = await params.admin.storage
    .from(BACKUP_BUCKET)
    .list("", { limit: 500 });

  const existingNames = (existingList ?? []).map((f) => f.name);
  const plan = resolveBackupPlan({
    existingObjectNames: existingNames,
    requestedType: params.requestedType,
    now,
  });

  let baseBackupId: string | null = null;
  if (plan.backupType === "differential" && plan.baseBackupFilename) {
    const { data: baseBlob } = await params.admin.storage
      .from(BACKUP_BUCKET)
      .download(plan.baseBackupFilename);

    if (baseBlob) {
      const baseBytes = Buffer.from(await baseBlob.arrayBuffer());
      const baseUnpacked = unpackAndVerifyBackup(baseBytes);
      baseBackupId = baseUnpacked.manifest.backup_id;
    } else {
      // Fall back to Full if baseline download fails
      plan.backupType = "full";
      plan.baseBackupAt = null;
    }
  }

  const { error: expiryError } = await params.admin.rpc("expire_reminder_text");
  if (expiryError) throw new Error(`Failed expiring reminders: ${expiryError.message}`);
  const tables = await exportAllTables(params.admin);
  const storageObjects = includeStorage
    ? await exportStorageObjects(params.admin, tables, plan.baseBackupAt)
    : [];

  const { archive, manifest, filename } = packEncryptedBackup({
    backupType: plan.backupType,
    baseBackupId,
    baseBackupAt: plan.baseBackupAt,
    includeStorage,
    tables,
    storageObjects,
    now,
  });

  // Self-verify archive immediately after packing (decrypt + SHA-256 + centavo checksum)
  unpackAndVerifyBackup(archive);

  if (uploadToBucket) {
    const { error: uploadError } = await params.admin.storage
      .from(BACKUP_BUCKET)
      .upload(filename, archive, {
        contentType: "application/octet-stream",
        upsert: false,
      });

    if (uploadError) {
      await recordAuditEvent({
        action: "backup_failed",
        targetType: "backup",
        targetId: filename,
        status: "error",
        metadata: { stage: "upload", backup_type: plan.backupType },
      });
      throw new Error(`Failed to upload backup archive: ${uploadError.message}`);
    }
  }

  await recordAuditEvent({
    action: "backup_created",
    targetType: "backup",
    targetId: manifest.backup_id,
    status: "success",
    metadata: {
      filename,
      backup_type: manifest.backup_type,
      bytes: archive.length,
      storage_objects: manifest.storage_object_count,
    },
  });

  await recordAuditEvent({
    action: "backup_verified",
    targetType: "backup",
    targetId: manifest.backup_id,
    status: "success",
    metadata: {
      filename,
      net_utang_centavos: manifest.ledger_checksum.net_utang_centavos,
    },
  });

  return {
    filename,
    backupType: manifest.backup_type,
    bytes: archive.length,
    verified: true,
    manifest,
    archive,
  };
}

export async function pruneExpiredBackups(params: {
  admin: SupabaseClient<Database>;
  retentionDays?: number;
  now?: Date;
}): Promise<{ pruned: string[] }> {
  const retentionDays =
    params.retentionDays ??
    Math.max(14, Number(process.env.BACKUP_RETENTION_DAYS || 60));

  const { data: list, error } = await params.admin.storage
    .from(BACKUP_BUCKET)
    .list("", { limit: 1000 });

  if (error || !list) {
    return { pruned: [] };
  }

  const toDelete = selectBackupChainObjectsToPrune(
    list.map((f) => f.name),
    retentionDays,
    params.now ?? new Date()
  );

  if (toDelete.length === 0) {
    return { pruned: [] };
  }

  const { error: removeError } = await params.admin.storage
    .from(BACKUP_BUCKET)
    .remove(toDelete);

  if (removeError) {
    throw new Error(`Failed to prune backups: ${removeError.message}`);
  }

  await recordAuditEvent({
    action: "backup_pruned",
    targetType: "backup",
    status: "success",
    metadata: { pruned_count: toDelete.length },
  });

  return { pruned: toDelete };
}

export interface RestoreResult {
  dryRun: boolean;
  verified: boolean;
  manifests: BackupManifest[];
  tableCounts: BackupManifest["table_counts"];
  totalStorageObjects: number;
  ledgerChecksum: LedgerChecksum;
}

export async function restoreSystemBackup(params: {
  admin: SupabaseClient<Database>;
  archives: Buffer[];
  dryRun?: boolean;
}): Promise<RestoreResult> {
  const dryRun = params.dryRun ?? true;
  if (params.archives.length === 0 || params.archives.length > 2) {
    throw new Error("Provide 1 archive (Full) or 2 archives (Full + Differential).");
  }

  const payloads = params.archives.map((buf) => unpackAndVerifyBackup(buf));
  const fullPayload = payloads[0];

  if (fullPayload.manifest.backup_type !== "full") {
    throw new Error("First restore archive must be a Full backup.");
  }

  let effectiveTables = fullPayload.tables;
  const storageMap = new Map(
    fullPayload.storage_objects.map((o) => [o.path, o])
  );

  if (payloads.length === 2) {
    const diffPayload = payloads[1];
    if (diffPayload.manifest.backup_type !== "differential") {
      throw new Error("Second restore archive must be a Differential backup.");
    }
    if (diffPayload.manifest.base_backup_id !== fullPayload.manifest.backup_id) {
      throw new Error(
        `Differential base_backup_id (${diffPayload.manifest.base_backup_id}) does not match Full backup (${fullPayload.manifest.backup_id}).`
      );
    }
    // Latest differential holds full DB snapshot + incremental Storage photos
    effectiveTables = diffPayload.tables;
    for (const obj of diffPayload.storage_objects) {
      storageMap.set(obj.path, obj);
    }
  }

  const effectiveChecksum = computeLedgerChecksum(effectiveTables.entries);
  const effectiveCounts: BackupManifest["table_counts"] = {
    stores: effectiveTables.stores.length,
    customers: effectiveTables.customers.length,
    pages: effectiveTables.pages.length,
    entries: effectiveTables.entries.length,
    reminders: effectiveTables.reminders.length,
    audit_logs: effectiveTables.audit_logs.length,
  };

  if (dryRun) {
    return {
      dryRun: true,
      verified: true,
      manifests: payloads.map((p) => p.manifest),
      tableCounts: effectiveCounts,
      totalStorageObjects: storageMap.size,
      ledgerChecksum: effectiveChecksum,
    };
  }

  // FK-ordered idempotent upserts via service_role (bypasses RLS & authenticated-only triggers)
  const upsertOrder: Array<{
    table: keyof BackupTables;
    rows: Record<string, unknown>[];
    conflict?: string;
  }> = [
    { table: "stores", rows: effectiveTables.stores },
    { table: "customers", rows: effectiveTables.customers },
    { table: "pages", rows: effectiveTables.pages },
    { table: "entries", rows: effectiveTables.entries },
    { table: "reminders", rows: effectiveTables.reminders.filter((row) => Date.parse(row.created_at) > Date.now() - 30 * 86_400_000) },
    { table: "store_items", rows: effectiveTables.store_items ?? [], conflict: "store_id,normalized_name" },
    { table: "entry_costs", rows: effectiveTables.entry_costs ?? [], conflict: "entry_id" },
    { table: "reminder_dispatches", rows: effectiveTables.reminder_dispatches ?? [], conflict: "customer_id,id" },
    {
      table: "audit_logs",
      rows: effectiveTables.audit_logs.map((a) => ({
        ...a,
        metadata: (a.metadata ?? {}) as Database["public"]["Tables"]["audit_logs"]["Insert"]["metadata"],
      })),
    },
  ];

  for (const step of upsertOrder) {
    if (step.rows.length === 0) continue;
    const { error } = await params.admin
      .from(step.table)
      .upsert(step.rows as never[], { onConflict: step.conflict ?? "id" });

    if (error) {
      throw new Error(`Restore upsert failed on ${step.table}: ${error.message}`);
    }
  }

  for (const obj of storageMap.values()) {
    const bytes = Buffer.from(obj.base64_data, "base64");
    const { error } = await params.admin.storage
      .from(SOURCE_STORAGE_BUCKET)
      .upload(obj.path, bytes, {
        contentType: obj.content_type,
        upsert: true,
      });

    if (error) {
      throw new Error(`Restore storage upload failed for ${obj.path}: ${error.message}`);
    }
  }

  // Post-restore live DB centavo verification
  const liveEntries = await fetchAllRows<{
    amount: number;
    unapplied_amount?: number | null;
    entry_type: "credit" | "payment" | "cash_sale";
    confirmed_by_user: boolean;
  }>(params.admin, "entries");
  const liveChecksum = computeLedgerChecksum(
    liveEntries.map((e) => ({ ...e, amount: Number(e.amount) }))
  );

  if (liveChecksum.net_utang_centavos !== effectiveChecksum.net_utang_centavos) {
    throw new Error(
      `Post-restore centavo mismatch: live=${liveChecksum.net_utang_centavos} expected=${effectiveChecksum.net_utang_centavos}`
    );
  }

  await recordAuditEvent({
    action: "backup_restored",
    targetType: "backup",
    targetId: payloads[payloads.length - 1].manifest.backup_id,
    status: "success",
    metadata: {
      archives: payloads.length,
      storage_objects: storageMap.size,
      net_utang_centavos: liveChecksum.net_utang_centavos,
    },
  });

  return {
    dryRun: false,
    verified: true,
    manifests: payloads.map((p) => p.manifest),
    tableCounts: effectiveCounts,
    totalStorageObjects: storageMap.size,
    ledgerChecksum: liveChecksum,
  };
}
