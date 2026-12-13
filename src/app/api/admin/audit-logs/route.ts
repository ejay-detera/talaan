import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/security/admin-auth";
import { recordAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/http";
import {
  RATE_LIMITS,
  checkRateLimit,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { listAuditLogs } from "@/services/admin/audit-logs";

const AuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  action: z.string().trim().min(1).max(80).optional(),
  status: z.enum(["success", "denied", "error"]).optional(),
  storeId: z.string().uuid().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function GET(request: NextRequest) {
  const gate = await requireAdminUser("/api/admin/audit-logs");
  if (!gate.ok) return gate.response;

  const rateCheck = await checkRateLimit({
    key: `admin_read:${gate.user.id}`,
    ...RATE_LIMITS.admin_read,
  });
  if (!rateCheck.allowed) {
    return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
  }

  const sp = request.nextUrl.searchParams;
  const parsed = AuditLogsQuerySchema.safeParse({
    page: sp.get("page") ?? undefined,
    limit: sp.get("limit") ?? undefined,
    action: sp.get("action") || undefined,
    status: sp.get("status") || undefined,
    storeId: sp.get("storeId") || undefined,
    from: sp.get("from") || undefined,
    to: sp.get("to") || undefined,
  });

  if (!parsed.success) {
    return safeErrorResponse(
      "VALIDATION_ERROR",
      "Invalid audit log filter parameters.",
      400
    );
  }

  try {
    const admin = createAdminClient();
    const result = await listAuditLogs(admin, parsed.data);

    await recordAuditEvent({
      action: "admin_audit_viewed",
      actorId: gate.user.id,
      targetType: "audit_logs",
      status: "success",
      metadata: {
        page: parsed.data.page,
        limit: parsed.data.limit,
        filter_status: parsed.data.status ?? "all",
      },
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err: unknown) {
    return safeErrorResponse(
      "SERVER_ERROR",
      "Failed to load audit logs.",
      500,
      { route: "/api/admin/audit-logs", err }
    );
  }
}
