import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ConfirmPageSchema } from "@/lib/schemas";
import { prepareConfirmation } from "@/lib/ledger/confirm";
import { isValidUuid, safeErrorResponse } from "@/lib/security/http";
import { recordAuditEvent } from "@/lib/security/audit";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const { id } = await params;

  if (!isValidUuid(id)) {
    return safeErrorResponse("INVALID_ID", "Valid page UUID is required.", 400);
  }

  try {
    const supabase = await createClient();

    // 1. Authenticate store owner
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) {
      return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);
    }

    // 2. Fetch page row under Postgres RLS
    const { data: page, error: pageError } = await supabase
      .from("pages")
      .select("id, status, store_id")
      .eq("id", id)
      .maybeSingle();

    if (pageError || !page) {
      return safeErrorResponse("NOT_FOUND", "Notebook page not found.", 404);
    }

    // 3. Idempotency guard: reject duplicate confirmation
    if (page.status === "confirmed") {
      return safeErrorResponse(
        "ALREADY_CONFIRMED",
        "Page has already been confirmed into the ledger.",
        409
      );
    }

    if (page.status !== "needs_review") {
      return safeErrorResponse(
        "INVALID_PAGE_STATE",
        "Only pages in review state can be confirmed.",
        409
      );
    }

    // 4. Parse request body and schema validation
    const rawBody = await request.json().catch(() => null);
    const parseResult = ConfirmPageSchema.safeParse(rawBody);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid confirmation payload.",
            details: parseResult.error.flatten(),
          },
        },
        { status: 422, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { written_total, entries } = parseResult.data;

    // 5. Deterministic centavo re-verification in TypeScript
    let prepared;
    try {
      prepared = prepareConfirmation(entries, written_total);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Ledger validation failed";
      const code = msg.startsWith("UNRESOLVED_MISMATCH")
        ? "UNRESOLVED_MISMATCH"
        : msg.startsWith("CUSTOMER_REQUIRED")
        ? "CUSTOMER_REQUIRED"
        : "VALIDATION_ERROR";

      return safeErrorResponse(code, msg, 422);
    }

    // 6. Execute atomic commit via Postgres RPC (authoritative SQL total recomputation)
    const { data: rpcResult, error: rpcError } = await supabase.rpc("confirm_page", {
      p_page_id: id,
      p_payload: {
        written_total: written_total ?? null,
        computed_total: prepared.computed_total,
        has_page_discrepancy: prepared.has_page_discrepancy,
        discrepancy_diff: prepared.discrepancy_diff,
        entries: prepared.entries,
      },
    });

    if (rpcError) {
      const excess = /^OVERPAYMENT_REVIEW:(\d+):(\d+(?:\.\d+)?)$/.exec(rpcError.message);
      if (excess) {
        return NextResponse.json({ error: { code: "OVERPAYMENT_REVIEW", row: Number(excess[1]), unapplied_amount: Number(excess[2]) } }, { status: 409 });
      }
      if (rpcError.message.includes("ALREADY_CONFIRMED")) {
        return safeErrorResponse(
          "ALREADY_CONFIRMED",
          "Page has already been confirmed.",
          409
        );
      }
      if (rpcError.message.includes("CUSTOMER_STORE_MISMATCH")) {
        return safeErrorResponse(
          "FORBIDDEN",
          "One or more linked customers do not belong to this store.",
          403
        );
      }
      if (rpcError.message.includes("INVALID_PAGE_STATE")) {
        return safeErrorResponse(
          "INVALID_PAGE_STATE",
          "Page is not eligible for confirmation.",
          409
        );
      }

      return safeErrorResponse(
        "SERVER_ERROR",
        "Unable to confirm notebook page.",
        500,
        { route: "/api/pages/[id]/confirm", err: rpcError }
      );
    }

    void recordAuditEvent(
      {
        action: "page_confirmed",
        actorId: authData.user.id,
        storeId: page.store_id,
        targetType: "page",
        targetId: page.id,
        status: "success",
        metadata: {
          entry_count: prepared.entries.length,
          computed_total: prepared.computed_total,
        },
      },
      supabase
    );

    return NextResponse.json(rpcResult, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err: unknown) {
    return safeErrorResponse("SERVER_ERROR", "Confirmation failed.", 500, {
      route: "/api/pages/[id]/confirm",
      err,
    });
  }
}
