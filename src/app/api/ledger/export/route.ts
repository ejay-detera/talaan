import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { listConfirmedStoreLedgerRows } from "@/services/customers";
import { formatLedgerCsv } from "@/lib/ledger/summary";
import { safeErrorResponse } from "@/lib/security/http";
import {
  checkRateLimit,
  RATE_LIMITS,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { recordAuditEvent } from "@/lib/security/audit";

export async function GET() {
  const supabase = await createClient();

  try {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return safeErrorResponse(
        "UNAUTHORIZED",
        "Authentication required to export the ledger.",
        401
      );
    }

    const rateCheck = await checkRateLimit({
      key: `export:${user.id}`,
      ...RATE_LIMITS.export,
    });
    if (!rateCheck.allowed) {
      void recordAuditEvent(
        {
          action: "rate_limit_exceeded",
          actorId: user.id,
          targetType: "route",
          targetId: "/api/ledger/export",
          status: "denied",
        },
        supabase
      );
      return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
    }

    const rows = await listConfirmedStoreLedgerRows(supabase);
    const csvContent = formatLedgerCsv(rows);
    const todayStr = new Date().toISOString().slice(0, 10);

    void recordAuditEvent(
      {
        action: "ledger_exported",
        actorId: user.id,
        targetType: "ledger",
        status: "success",
        metadata: { row_count: rows.length },
      },
      supabase
    );

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="talaan-ledger-${todayStr}.csv"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: unknown) {
    return safeErrorResponse(
      "INTERNAL_ERROR",
      "Unable to export ledger right now.",
      500,
      { route: "/api/ledger/export", err }
    );
  }
}
