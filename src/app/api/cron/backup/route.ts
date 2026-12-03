import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSystemBackup, pruneExpiredBackups } from "@/lib/backup/service";
import { safeErrorResponse, safeTimingEqual } from "@/lib/security/http";

export const maxDuration = 60;

/**
 * Daily Automated Encrypted Backup Cron (SAM Phase 2 — Monthly Full + Daily Differential)
 * Authenticated via constant-time CRON_SECRET comparison.
 */
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization") ?? "";
  const cronSecret = process.env.CRON_SECRET;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const backupKey = process.env.BACKUP_ENCRYPTION_KEY;

  if (!cronSecret || !serviceRoleKey || !backupKey) {
    return safeErrorResponse(
      "SERVER_MISCONFIGURED",
      "Scheduled backup service is unavailable.",
      500,
      { route: "/api/cron/backup" }
    );
  }

  if (!safeTimingEqual(authHeader, `Bearer ${cronSecret}`)) {
    return safeErrorResponse("UNAUTHORIZED", "Unauthorized.", 401);
  }

  try {
    const admin = createAdminClient();
    const result = await createSystemBackup({
      admin,
      requestedType: "auto",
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
    return safeErrorResponse("SERVER_ERROR", "Scheduled backup failed.", 500, {
      route: "/api/cron/backup",
      err,
    });
  }
}
