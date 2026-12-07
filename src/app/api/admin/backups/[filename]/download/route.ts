import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseBackupFilename } from "@/lib/backup/bundle";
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
import { downloadSystemBackup } from "@/services/admin/backups";

const DownloadRequestSchema = z.object({
  password: z.string().min(1, "Password is required.").max(128),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const gate = await requireAdminUser("/api/admin/backups/[filename]/download");
  if (!gate.ok) return gate.response;

  const rateCheck = await checkRateLimit({
    key: `admin_backup_download:${gate.user.id}`,
    ...RATE_LIMITS.admin_backup_download,
  });
  if (!rateCheck.allowed) {
    return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
  }

  const { filename: rawFilename } = await context.params;
  const filename = decodeURIComponent(rawFilename);
  const parsedName = parseBackupFilename(filename);

  if (!parsedName) {
    return safeErrorResponse(
      "INVALID_FILENAME",
      "Invalid backup archive filename.",
      400
    );
  }

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return safeErrorResponse("VALIDATION_ERROR", "Password is required.", 400);
  }

  const parsedBody = DownloadRequestSchema.safeParse(bodyJson);
  if (!parsedBody.success) {
    return safeErrorResponse("VALIDATION_ERROR", "Password is required.", 400);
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
    parsedBody.data.password
  );

  if (!validPassword) {
    await recordAuditEvent({
      action: "admin_backup_download_denied",
      actorId: gate.user.id,
      targetType: "backup",
      targetId: parsedName.name,
      status: "denied",
      metadata: { reason: "invalid_password" },
    });
    return safeErrorResponse(
      "INVALID_PASSWORD",
      "Incorrect password. Backup download denied.",
      401
    );
  }

  try {
    const admin = createAdminClient();
    const bytes = await downloadSystemBackup(admin, parsedName.name);

    await recordAuditEvent({
      action: "admin_backup_downloaded",
      actorId: gate.user.id,
      targetType: "backup",
      targetId: parsedName.name,
      status: "success",
      metadata: {
        backup_type: parsedName.backupType,
        bytes: bytes.length,
      },
    });

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${parsedName.name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    return safeErrorResponse(
      "BACKUP_NOT_FOUND",
      "Backup archive could not be retrieved.",
      404,
      { route: "/api/admin/backups/[filename]/download", err }
    );
  }
}
