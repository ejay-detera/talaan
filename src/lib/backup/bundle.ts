/**
 * AES-256-GCM Encrypted Backup Archive Packaging & Integrity Verification (SAM Phase 2)
 *
 * Binary Envelope (`TLBK`):
 *   [4B Magic "TLBK"][12B IV][16B GCM Auth Tag][16B Archive UUID bytes][Ciphertext (Gzipped JSON)]
 * Uses dedicated `BACKUP_ENCRYPTION_KEY` (separate from `DATA_ENCRYPTION_KEY`),
 * plus optional `BACKUP_ENCRYPTION_KEY_PREVIOUS` for key rotation.
 */
import crypto from "node:crypto";
import zlib from "node:zlib";
import { toCentavos } from "@/lib/ledger/math";
import {
  BackupPayloadSchema,
  type BackupManifest,
  type BackupPayload,
  type BackupTables,
  type BackupType,
  type LedgerChecksum,
} from "./schemas";

const BACKUP_MAGIC = Buffer.from("TLBK", "ascii");
const IV_BYTES = 12;
const TAG_BYTES = 16;
const UUID_BYTES = 16;
const HEADER_BYTES = BACKUP_MAGIC.length + IV_BYTES + TAG_BYTES + UUID_BYTES;

const FILENAME_REGEX =
  /^backup-(full|diff)-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z_([0-9a-f]{8})\.talaan\.enc$/i;

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("Backup crypto must only execute on the server.");
  }
}

function parseKey(raw: string, envName: string): Buffer {
  const trimmed = raw.trim();
  const buf = /^[0-9a-fA-F]{64}$/.test(trimmed)
    ? Buffer.from(trimmed, "hex")
    : Buffer.from(trimmed, "base64");

  if (buf.length !== 32) {
    throw new Error(`${envName} must decode to 32 bytes (256 bits) for AES-256-GCM.`);
  }
  return buf;
}

function getBackupKeys(): Buffer[] {
  assertServerOnly();
  const primaryRaw = process.env.BACKUP_ENCRYPTION_KEY;
  if (!primaryRaw) {
    throw new Error(
      "BACKUP_ENCRYPTION_KEY is not configured. Provide a 32-byte hex or base64 key."
    );
  }
  const keys = [parseKey(primaryRaw, "BACKUP_ENCRYPTION_KEY")];
  const prevRaw = process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;
  if (prevRaw && prevRaw.trim().length > 0) {
    keys.push(parseKey(prevRaw, "BACKUP_ENCRYPTION_KEY_PREVIOUS"));
  }
  return keys;
}

function uuidToBytes(uuid: string): Buffer {
  return Buffer.from(uuid.replace(/-/g, ""), "hex");
}

function bytesToUuid(buf: Buffer): string {
  const h = buf.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

export function computeLedgerChecksum(
  entries: Array<{
    amount: number;
    unapplied_amount?: number | null;
    entry_type: "credit" | "payment" | "cash_sale";
    confirmed_by_user: boolean;
  }>
): LedgerChecksum {
  let confirmedCount = 0;
  let creditCentavos = 0;
  let paymentCentavos = 0;
  let cashCentavos = 0;

  for (const entry of entries) {
    if (!entry.confirmed_by_user) continue;
    confirmedCount += 1;
    const amt = toCentavos(Number(entry.amount));
    if (entry.entry_type === "credit") creditCentavos += amt;
    else if (entry.entry_type === "payment") paymentCentavos += amt - toCentavos(entry.unapplied_amount ?? 0);
    else if (entry.entry_type === "cash_sale") cashCentavos += amt;
  }

  return {
    confirmed_entry_count: confirmedCount,
    confirmed_credit_centavos: creditCentavos,
    confirmed_payment_centavos: paymentCentavos,
    confirmed_cash_centavos: cashCentavos,
    net_utang_centavos: creditCentavos - paymentCentavos,
  };
}

function computeBodySha256(
  tables: BackupTables,
  storageObjects: BackupPayload["storage_objects"]
): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify({ tables, storage_objects: storageObjects }), "utf8")
    .digest("hex");
}

export function buildBackupFilename(
  backupType: BackupType,
  createdAt: Date,
  backupId: string
): string {
  const prefix = backupType === "full" ? "full" : "diff";
  const isoStamp = createdAt.toISOString().slice(0, 19).replace(/:/g, "-") + "Z";
  const shortId = backupId.replace(/-/g, "").slice(0, 8).toLowerCase();
  return `backup-${prefix}-${isoStamp}_${shortId}.talaan.enc`;
}

export interface ParsedBackupFilename {
  name: string;
  backupType: BackupType;
  monthKey: string;
  createdAtIso: string;
  idPrefix: string;
}

export function parseBackupFilename(name: string): ParsedBackupFilename | null {
  const match = FILENAME_REGEX.exec(name);
  if (!match) return null;
  const [, rawType, datePart, hh, mm, ss, idPrefix] = match;
  const createdAtIso = `${datePart}T${hh}:${mm}:${ss}.000Z`;
  return {
    name,
    backupType: rawType === "full" ? "full" : "differential",
    monthKey: datePart.slice(0, 7),
    createdAtIso,
    idPrefix: idPrefix.toLowerCase(),
  };
}

export function packEncryptedBackup(params: {
  backupType: BackupType;
  baseBackupId?: string | null;
  baseBackupAt?: string | null;
  includeStorage: boolean;
  tables: BackupTables;
  storageObjects: BackupPayload["storage_objects"];
  now?: Date;
}): { archive: Buffer; manifest: BackupManifest; filename: string } {
  const [primaryKey] = getBackupKeys();
  const createdAt = params.now ?? new Date();
  const backupId = crypto.randomUUID();
  const ledgerChecksum = computeLedgerChecksum(params.tables.entries);
  const payloadSha256 = computeBodySha256(params.tables, params.storageObjects);

  const manifest: BackupManifest = {
    version: 1,
    backup_id: backupId,
    backup_type: params.backupType,
    base_backup_id: params.baseBackupId ?? null,
    base_backup_at: params.baseBackupAt ?? null,
    created_at: createdAt.toISOString(),
    include_storage: params.includeStorage,
    table_counts: {
      stores: params.tables.stores.length,
      customers: params.tables.customers.length,
      pages: params.tables.pages.length,
      entries: params.tables.entries.length,
      reminders: params.tables.reminders.length,
      audit_logs: params.tables.audit_logs.length,
    },
    storage_object_count: params.storageObjects.length,
    ledger_checksum: ledgerChecksum,
    payload_sha256: payloadSha256,
  };

  const payload: BackupPayload = {
    manifest,
    tables: params.tables,
    storage_objects: params.storageObjects,
  };

  const gzipped = zlib.gzipSync(Buffer.from(JSON.stringify(payload), "utf8"), {
    level: 6,
  });

  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", primaryKey, iv);
  cipher.setAAD(Buffer.from(`talaan-backup:v1:${backupId}`, "utf8"));

  const ciphertext = Buffer.concat([cipher.update(gzipped), cipher.final()]);
  const tag = cipher.getAuthTag();
  const archive = Buffer.concat([
    BACKUP_MAGIC,
    iv,
    tag,
    uuidToBytes(backupId),
    ciphertext,
  ]);

  return {
    archive,
    manifest,
    filename: buildBackupFilename(params.backupType, createdAt, backupId),
  };
}

export function unpackAndVerifyBackup(archive: Buffer): BackupPayload {
  if (archive.length <= HEADER_BYTES || !archive.subarray(0, 4).equals(BACKUP_MAGIC)) {
    throw new Error("Invalid backup archive header (expected TLBK envelope).");
  }

  const iv = archive.subarray(4, 4 + IV_BYTES);
  const tag = archive.subarray(4 + IV_BYTES, 4 + IV_BYTES + TAG_BYTES);
  const idBytes = archive.subarray(4 + IV_BYTES + TAG_BYTES, HEADER_BYTES);
  const ciphertext = archive.subarray(HEADER_BYTES);
  const backupId = bytesToUuid(idBytes);

  const keys = getBackupKeys();
  const aad = Buffer.from(`talaan-backup:v1:${backupId}`, "utf8");

  let decrypted: Buffer | null = null;
  for (const key of keys) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAAD(aad);
      decipher.setAuthTag(tag);
      decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      break;
    } catch {
      // Try next key during rotation
    }
  }

  if (!decrypted) {
    throw new Error("Backup decryption or GCM authentication failed.");
  }

  const rawJson = zlib.gunzipSync(decrypted).toString("utf8");
  const parsed = BackupPayloadSchema.parse(JSON.parse(rawJson));

  if (parsed.manifest.backup_id !== backupId) {
    throw new Error("Backup manifest ID mismatch.");
  }

  const actualSha = computeBodySha256(parsed.tables, parsed.storage_objects);
  if (actualSha !== parsed.manifest.payload_sha256) {
    throw new Error("Backup payload SHA-256 integrity verification failed.");
  }

  const actualChecksum = computeLedgerChecksum(parsed.tables.entries);
  if (
    JSON.stringify(actualChecksum) !== JSON.stringify(parsed.manifest.ledger_checksum)
  ) {
    throw new Error("Backup centavo ledger checksum verification failed.");
  }

  if (
    parsed.tables.stores.length !== parsed.manifest.table_counts.stores ||
    parsed.tables.customers.length !== parsed.manifest.table_counts.customers ||
    parsed.tables.pages.length !== parsed.manifest.table_counts.pages ||
    parsed.tables.entries.length !== parsed.manifest.table_counts.entries ||
    parsed.tables.reminders.length !== parsed.manifest.table_counts.reminders ||
    parsed.tables.audit_logs.length !== parsed.manifest.table_counts.audit_logs ||
    parsed.storage_objects.length !== parsed.manifest.storage_object_count
  ) {
    throw new Error("Backup row or storage object count mismatch.");
  }

  return parsed;
}
