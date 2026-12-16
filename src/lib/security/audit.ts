/**
 * Append-Only Security Audit Logger (OWASP A09)
 *
 * Writes sanitized security and financial audit events to `public.audit_logs`.
 * Strips sensitive keys (passwords, secrets, tokens, phone numbers, message bodies)
 * before persistence so logs remain free of credentials and raw PII.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database";
import { createAdminClient } from "@/lib/supabase/admin";

export const AUDIT_ACTIONS = [
  "auth_login_succeeded",
  "auth_login_failed",
  "auth_signup_requested",
  "auth_signup_failed",
  "auth_otp_verified",
  "auth_otp_failed",
  "auth_password_reset_requested",
  "auth_password_updated",
  "auth_logout",
  "auth_confirm_succeeded",
  "auth_confirm_failed",
  "store_name_updated",
  "page_extracted",
  "page_extract_retake",
  "page_extract_failed",
  "page_confirmed",
  "page_confirm_failed",
  "page_image_viewed",
  "direct_payment_recorded",
  "customer_phone_updated",
  "customer_email_updated",
  "customer_credit_limit_updated",
  "inventory_item_saved",
  "inventory_item_deleted",
  "inventory_stock_deducted",
  "entry_cost_recorded",
  "email_sent",
  "email_failed",
  "reminder_drafted",
  "sms_sent",
  "sms_failed",
  "ask_queried",
  "ask_failed",
  "ledger_exported",
  "demo_auth_used",
  "demo_cleanup_run",
  "rate_limit_exceeded",
  "backup_created",
  "backup_verified",
  "backup_restored",
  "backup_pruned",
  "backup_failed",
  "admin_access_denied",
  "admin_audit_viewed",
  "admin_backup_downloaded",
  "admin_backup_download_denied",
  "admin_backups_listed",
  "admin_stores_listed",
  "admin_store_viewed",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditEventInput {
  action: AuditAction;
  actorId?: string | null;
  storeId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  status: "success" | "denied" | "error";
  metadata?: Record<string, string | number | boolean | null>;
}

const REDACTED_KEYS = new Set([
  "password",
  "token",
  "secret",
  "api_key",
  "apikey",
  "phone",
  "phone_optional",
  "recipient",
  "message",
  "authorization",
]);

function sanitizeMetadata(
  meta?: Record<string, string | number | boolean | null>
): Json {
  if (!meta) return {};
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) continue;
    clean[k] = typeof v === "string" ? v.slice(0, 120) : v;
  }
  return clean;
}

export async function recordAuditEvent(
  event: AuditEventInput,
  fallbackClient?: SupabaseClient<Database>
): Promise<void> {
  const payload = {
    actor_id: event.actorId ?? null,
    store_id: event.storeId ?? null,
    action: event.action,
    target_type: event.targetType ?? null,
    target_id: event.targetId ?? null,
    status: event.status,
    metadata: sanitizeMetadata(event.metadata),
  };

  try {
    const hasServiceRole = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
        process.env.NEXT_PUBLIC_SUPABASE_URL &&
        !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("dummy")
    );

    const client = hasServiceRole ? createAdminClient() : fallbackClient;
    if (!client || typeof client.from !== "function") {
      return;
    }

    const table = client.from("audit_logs");
    if (!table || typeof table.insert !== "function") {
      return;
    }

    await table.insert(payload);
  } catch {
    // Telemetry failure must not abort committed financial operations
  }
}
