import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/security/admin-auth";
import { recordAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/http";
import {
  RATE_LIMITS,
  checkRateLimit,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { listAllUserStores } from "@/services/admin/ledgers";

export async function GET() {
  const gate = await requireAdminUser("/api/admin/stores");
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
    const stores = await listAllUserStores(admin);
    void recordAuditEvent(
      {
        action: "admin_stores_listed",
        actorId: gate.user.id,
        targetType: "store",
        status: "success",
        metadata: { count: stores.length },
      },
      admin
    );
    return NextResponse.json(
      { stores },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    return safeErrorResponse(
      "SERVER_ERROR",
      "Failed to load user stores.",
      500,
      { route: "/api/admin/stores", err }
    );
  }
}
