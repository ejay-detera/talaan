import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { selectExpiredAnonymousUsers, type CleanupUserCandidate } from "@/lib/demo-cleanup";
import { safeErrorResponse, safeTimingEqual } from "@/lib/security/http";
import { recordAuditEvent } from "@/lib/security/audit";

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization") ?? "";
  const cronSecret = process.env.CRON_SECRET;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  // 1. Fail closed without leaking environment variable names (OWASP A05)
  if (!cronSecret || !serviceRoleKey) {
    return safeErrorResponse(
      "SERVER_MISCONFIGURED",
      "Scheduled cleanup is unavailable.",
      500,
      { route: "/api/cron/cleanup-demo" }
    );
  }

  // 2. Constant-time cron secret verification (OWASP A02)
  if (!safeTimingEqual(authHeader, `Bearer ${cronSecret}`)) {
    return safeErrorResponse("UNAUTHORIZED", "Unauthorized.", 401);
  }

  try {
    const admin = createAdminClient();

    // 3. List users
    const { data: userData, error: listError } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });

    if (listError || !userData?.users) {
      return safeErrorResponse(
        "SERVER_ERROR",
        "Unable to enumerate cleanup candidates.",
        500,
        { route: "/api/cron/cleanup-demo", err: listError }
      );
    }

    // 4. Filter expired anonymous users
    const expiredUsers = selectExpiredAnonymousUsers(
      userData.users as unknown as CleanupUserCandidate[]
    );

    let deletedCount = 0;
    let failedCount = 0;

    for (const user of expiredUsers) {
      try {
        const { data: stores } = await admin
          .from("stores")
          .select("id")
          .eq("owner_id", user.id);

        if (stores && stores.length > 0) {
          for (const store of stores) {
            const { data: files } = await admin.storage
              .from("notebook-pages")
              .list(store.id);

            if (files && files.length > 0) {
              const filePaths = files.map((f) => `${store.id}/${f.name}`);
              await admin.storage.from("notebook-pages").remove(filePaths);
            }
          }
        }

        const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
        if (deleteError) {
          failedCount++;
        } else {
          deletedCount++;
        }
      } catch {
        failedCount++;
      }
    }

    void recordAuditEvent({
      action: "demo_cleanup_run",
      targetType: "cron",
      targetId: "cleanup-demo",
      status: failedCount > 0 ? "error" : "success",
      metadata: {
        processed: expiredUsers.length,
        deleted_users: deletedCount,
        failed_users: failedCount,
      },
    });

    return NextResponse.json(
      {
        success: true,
        processed: expiredUsers.length,
        deleted_users: deletedCount,
        failed_users: failedCount,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    return safeErrorResponse("SERVER_ERROR", "Cron execution failed.", 500, {
      route: "/api/cron/cleanup-demo",
      err,
    });
  }
}
