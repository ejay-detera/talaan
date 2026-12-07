import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/security/admin-auth";
import { recordAuditEvent } from "@/lib/security/audit";
import { isValidUuid, safeErrorResponse } from "@/lib/security/http";
import {
  RATE_LIMITS,
  checkRateLimit,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { getReadOnlyStoreLedger } from "@/services/admin/ledgers";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdminUser("/api/admin/stores/[id]");
  if (!gate.ok) return gate.response;

  const rateCheck = await checkRateLimit({
    key: `admin_read:${gate.user.id}`,
    ...RATE_LIMITS.admin_read,
  });
  if (!rateCheck.allowed) {
    return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return safeErrorResponse("INVALID_ID", "Invalid store identifier.", 400);
  }

  try {
    const admin = createAdminClient();
    const ledger = await getReadOnlyStoreLedger(admin, id);

    if (!ledger) {
      return safeErrorResponse("NOT_FOUND", "Store not found.", 404);
    }

    await recordAuditEvent({
      action: "admin_store_viewed",
      actorId: gate.user.id,
      storeId: id,
      targetType: "store",
      targetId: id,
      status: "success",
      metadata: {
        confirmed_entries: ledger.totals.confirmed_entries,
      },
    });

    return NextResponse.json(ledger, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err: unknown) {
    return safeErrorResponse(
      "SERVER_ERROR",
      "Failed to load read-only store ledger.",
      500,
      { route: "/api/admin/stores/[id]", err }
    );
  }
}
