import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  recordDirectPayment,
  getCustomerBalanceDetail,
} from "@/services/customers";
import { isValidUuid, safeErrorResponse } from "@/lib/security/http";
import { recordAuditEvent } from "@/lib/security/audit";

const PaymentBodySchema = z.object({
  amount: z.number().finite().positive().multipleOf(0.01).max(99999999.99),
  note: z.string().trim().max(100).optional(),
  unapplied_amount: z.number().finite().nonnegative().multipleOf(0.01).max(99999999.99).optional(),
  apply_from: z.string().uuid().optional(),
});

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(req: Request, { params }: RouteParams) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return safeErrorResponse("INVALID_ID", "Valid customer UUID is required.", 400);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return safeErrorResponse("UNAUTHORIZED", "Not authenticated.", 401);
  }

  const body = await req.json().catch(() => null);
  if (body === null) {
    return safeErrorResponse("BAD_REQUEST", "Invalid JSON.", 400);
  }

  const parsed = PaymentBodySchema.safeParse(body);
  if (!parsed.success) {
    return safeErrorResponse(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid input.",
      400
    );
  }

  try {
    const entry = await recordDirectPayment(supabase, {
      customerId: id,
      amount: parsed.data.amount,
      item: parsed.data.note || "Counter cash payment",
      ...(parsed.data.unapplied_amount !== undefined ? { unappliedAmount: parsed.data.unapplied_amount } : {}),
      ...(parsed.data.apply_from ? { applicationSourceId: parsed.data.apply_from, item: "Applied credit" } : {}),
    });

    const detail = await getCustomerBalanceDetail(supabase, id);

    void recordAuditEvent(
      {
        action: "direct_payment_recorded",
        actorId: user.id,
        storeId: entry.store_id,
        targetType: "customer",
        targetId: id,
        status: "success",
        metadata: { amount: parsed.data.amount },
      },
      supabase
    );

    return NextResponse.json(
      {
        success: true,
        entry,
        balance: detail?.balance ?? 0,
        detail,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    const excess = err instanceof Error && /^OVERPAYMENT_REVIEW:(\d+(?:\.\d+)?)$/.exec(err.message);
    if (excess) {
      return NextResponse.json({ error: { code: "OVERPAYMENT_REVIEW", unapplied_amount: Number(excess[1]) } }, { status: 409 });
    }
    if (err instanceof Error && err.message === "INVALID_APPLICATION") {
      return safeErrorResponse("INVALID_APPLICATION", "Refresh this customer to check the available credit and balance.", 409);
    }
    if (err instanceof Error && err.message === "Customer not found") {
      return safeErrorResponse("NOT_FOUND", "Customer not found.", 404);
    }
    return safeErrorResponse("INTERNAL_ERROR", "Failed to record payment.", 500, {
      route: "/api/customers/[id]/payments",
      err,
    });
  }
}
