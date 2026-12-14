import { z } from "zod";

export const BackupTypeSchema = z.enum(["full", "differential"]);
export type BackupType = z.infer<typeof BackupTypeSchema>;

export const LedgerChecksumSchema = z.object({
  confirmed_entry_count: z.number().int().nonnegative(),
  confirmed_credit_centavos: z.number().int().nonnegative(),
  confirmed_payment_centavos: z.number().int().nonnegative(),
  confirmed_cash_centavos: z.number().int().nonnegative(),
  net_utang_centavos: z.number().int(),
});
export type LedgerChecksum = z.infer<typeof LedgerChecksumSchema>;

export const StoreBackupRowSchema = z.object({
  id: z.string().uuid(),
  owner_id: z.string().uuid(),
  name: z.string().min(1),
  created_at: z.string(),
});

export const CustomerBackupRowSchema = z.object({
  id: z.string().uuid(),
  store_id: z.string().uuid(),
  name: z.string().min(1),
  normalized_name: z.string(),
  phone_optional: z.string().nullable(),
  email_optional: z.string().nullable().optional(),
  credit_limit: z.number().nullable().optional(),
  created_at: z.string(),
});

export const PageBackupRowSchema = z.object({
  id: z.string().uuid(),
  store_id: z.string().uuid(),
  image_path: z.string(),
  page_date: z.string().nullable(),
  written_total: z.number().nullable(),
  computed_total: z.number(),
  has_page_discrepancy: z.boolean(),
  status: z.enum(["processing", "needs_review", "retake_requested", "confirmed"]),
  retake_reason: z.string().nullable(),
  model: z.string(),
  latency_ms: z.number().int().nullable(),
  created_at: z.string(),
  confirmed_at: z.string().nullable(),
});

export const EntryBackupRowSchema = z.object({
  id: z.string().uuid(),
  page_id: z.string().uuid().nullable(),
  store_id: z.string().uuid(),
  customer_id: z.string().uuid().nullable(),
  extracted_customer_name: z.string().nullable(),
  extracted_customer_phone: z.string().nullable().optional(),
  extracted_customer_email: z.string().nullable().optional(),
  item: z.string().min(1),
  quantity: z.number().nullable(),
  unit_price: z.number().nullable(),
  amount: z.number().nonnegative(),
  unapplied_amount: z.number().nullable().optional(),
  application_source_id: z.string().uuid().nullable().optional(),
  cost_price: z.number().nullable().optional(),
  entry_type: z.enum(["credit", "payment", "cash_sale"]),
  line_discrepancy: z.boolean(),
  confidence: z.number(),
  needs_review: z.boolean(),
  confirmed_by_user: z.boolean(),
  created_at: z.string(),
});

export const ReminderBackupRowSchema = z.object({
  id: z.string().uuid(),
  store_id: z.string().uuid(),
  customer_id: z.string().uuid(),
  tone: z.enum(["friendly", "firm"]),
  message: z.string().min(1),
  model: z.string(),
  created_at: z.string(),
});

export const AuditLogBackupRowSchema = z.object({
  id: z.string().uuid(),
  occurred_at: z.string(),
  actor_id: z.string().uuid().nullable(),
  store_id: z.string().uuid().nullable(),
  action: z.string().min(1),
  target_type: z.string().nullable(),
  target_id: z.string().nullable(),
  status: z.enum(["success", "denied", "error"]),
  metadata: z.unknown(),
});

export const StorageBackupObjectSchema = z.object({
  path: z.string().min(1),
  content_type: z.string().min(1),
  base64_data: z.string(),
});

export const BackupTablesSchema = z.object({
  stores: z.array(StoreBackupRowSchema),
  customers: z.array(CustomerBackupRowSchema),
  pages: z.array(PageBackupRowSchema),
  entries: z.array(EntryBackupRowSchema),
  reminders: z.array(ReminderBackupRowSchema),
  audit_logs: z.array(AuditLogBackupRowSchema),
  store_items: z.array(z.object({ store_id: z.string().uuid(), normalized_name: z.string(), name: z.string(), unit_price: z.number(), cost_price: z.number(), stock_qty: z.number().optional() })).optional(),
  entry_costs: z.array(z.object({ entry_id: z.string().uuid(), cost_price: z.number(), receipt_reference: z.string() })).optional(),
  reminder_dispatches: z.array(z.object({ customer_id: z.string().uuid(), id: z.string().uuid(), balance_cycle: z.string(),
    channel: z.enum(["sms", "email"]), status: z.enum(["reserved", "submitted", "failed", "unknown"]), created_at: z.string() })).optional(),
});
export type BackupTables = z.infer<typeof BackupTablesSchema>;

export const BackupManifestSchema = z.object({
  version: z.literal(1),
  backup_id: z.string().uuid(),
  backup_type: BackupTypeSchema,
  base_backup_id: z.string().uuid().nullable(),
  base_backup_at: z.string().nullable(),
  created_at: z.string(),
  include_storage: z.boolean(),
  table_counts: z.object({
    stores: z.number().int().nonnegative(),
    customers: z.number().int().nonnegative(),
    pages: z.number().int().nonnegative(),
    entries: z.number().int().nonnegative(),
    reminders: z.number().int().nonnegative(),
    audit_logs: z.number().int().nonnegative(),
  }),
  storage_object_count: z.number().int().nonnegative(),
  ledger_checksum: LedgerChecksumSchema,
  payload_sha256: z.string().length(64),
});
export type BackupManifest = z.infer<typeof BackupManifestSchema>;

export const BackupPayloadSchema = z.object({
  manifest: BackupManifestSchema,
  tables: BackupTablesSchema,
  storage_objects: z.array(StorageBackupObjectSchema),
});
export type BackupPayload = z.infer<typeof BackupPayloadSchema>;
