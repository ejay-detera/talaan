import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  requireAdminUser,
  verifyAdminPassword,
} from "@/lib/security/admin-auth";
import { recordAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/http";
import {
  RATE_LIMITS,
  checkRateLimit,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { createSystemBackup, pruneExpiredBackups } from "@/lib/backup/service";
import { listSystemBackups } from "@/services/admin/backups";

export const maxDuration = 60;

const CreateBackupRequestSchema = z.object({
  password: z.string().min(1, "Password is required.").max(128),
  type: z.enum(["auto", "full", "differential"]).optional().default("auto"),
});

export async function GET() {
  const gate = await requireAdminUser("/api/admin/backups");
  if (!gate.ok) return gate.response;

  const rateCheck = await checkRateLimit({
    key: `admin_read:${gate.user.id}`,
    ...RATE_LIMITS.admin_read,
  });
  if (!rateCheck.allowed) {
    return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
  }

  try {
    const admin = createAdminClient();
    const summary = await listSystemBackups(admin);
    void recordAuditEvent(
      {
        action: "admin_backups_listed",
        actorId: gate.user.id,
        targetType: "backup",
        status: "success",
      },
      admin
    );
    return NextResponse.json(summary, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err: unknown) {
    return safeErrorResponse(
      "SERVER_ERROR",
      "Failed to load backup history.",
      500,
      { route: "/api/admin/backups", err }
    );
  }
}

export async function POST(request: Request) {
  const gate = await requireAdminUser("/api/admin/backups");
  if (!gate.ok) return gate.response;

  const rateCheck = await checkRateLimit({
    key: `admin_backup_create:${gate.user.id}`,
    ...RATE_LIMITS.admin_backup_download,
  });
  if (!rateCheck.allowed) {
    return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateBackupRequestSchema.safeParse(body);
  if (!parsed.success) {
    return safeErrorResponse(
      "VALIDATION_ERROR",
      "Enter your administrator password and a valid backup type.",
      400
    );
  }

  if (!gate.user.email) {
    return safeErrorResponse(
      "FORBIDDEN",
      "Admin account lacks a verified email for password confirmation.",
      403
    );
  }

  const validPassword = await verifyAdminPassword(
    gate.user.email,
    parsed.data.password
  );
  if (!validPassword) {
    void recordAuditEvent({
      action: "admin_access_denied",
      actorId: gate.user.id,
      targetType: "backup",
      status: "denied",
      metadata: { reason: "invalid_password_on_create" },
    });
    return safeErrorResponse(
      "INVALID_PASSWORD",
      "Incorrect password. Backup creation denied.",
      401
    );
  }

  try {
    const admin = createAdminClient();
    const result = await createSystemBackup({
      admin,
      requestedType: parsed.data.type,
      includeStorage: true,
      uploadToBucket: true,
    });
    const pruneRes = await pruneExpiredBackups({ admin });

    return NextResponse.json(
      {
        success: true,
        backup_id: result.manifest.backup_id,
        filename: result.filename,
        backup_type: result.backupType,
        bytes: result.bytes,
        verified: result.verified,
        table_counts: result.manifest.table_counts,
        storage_object_count: result.manifest.storage_object_count,
        pruned_count: pruneRes.pruned.length,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : "";
    const firstZodIssue = err instanceof z.ZodError ? err.issues[0] : null;
    const userMessage = firstZodIssue
      ? `Backup schema validation failed at ${firstZodIssue.path.join(".")}: ${firstZodIssue.message}`
      : rawMsg.includes("BACKUP_ENCRYPTION_KEY")
      ? "Server backup encryption key is missing or invalid in environment configuration."
      : rawMsg.includes("Failed to upload backup archive")
      ? "Failed to upload encrypted archive to private storage bucket system-backups."
      : rawMsg.includes("Failed exporting table")
      ? "Failed to read store ledger tables during backup export."
      : rawMsg.includes("Failed expiring reminders")
      ? "Failed running reminder retention cleanup before backup."
      : "Unable to create encrypted backup archive.";

    return safeErrorResponse(
      "SERVER_ERROR",
      userMessage,
      500,
      { route: "/api/admin/backups", err }
    );
  }
}
