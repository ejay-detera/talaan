import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCustomerBalanceDetail } from "@/services/customers";
import { isValidUuid, safeErrorResponse } from "@/lib/security/http";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest | Request, { params }: RouteParams) {
  const { id } = await params;

  if (!isValidUuid(id)) {
    return safeErrorResponse("INVALID_ID", "Valid customer UUID is required.", 400);
  }

  try {
    const supabase = await createClient();

    // 1. Authenticate store owner
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) {
      return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);
    }

    // 2. Fetch customer balance detail and itemized confirmed entries
    const detail = await getCustomerBalanceDetail(supabase, id);

    if (!detail) {
      return safeErrorResponse("NOT_FOUND", "Customer not found.", 404);
    }

    return NextResponse.json(detail, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err: unknown) {
    return safeErrorResponse(
      "SERVER_ERROR",
      "Failed to get customer balance.",
      500,
      { route: "/api/customers/[id]/balance", err }
    );
  }
}
