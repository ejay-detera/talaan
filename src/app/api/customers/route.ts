import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { listCustomersWithBalances } from "@/services/customers";
import { safeErrorResponse } from "@/lib/security/http";

export async function GET() {
  const supabase = await createClient();

  try {
    // 1. Authenticate store owner
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) {
      return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);
    }

    // 2. Fetch customers and deterministic balances
    const result = await listCustomersWithBalances(supabase);

    return NextResponse.json(
      {
        customers: result.customers,
        total_store_utang: result.totalStoreUtang,
        active_debtor_count: result.activeDebtorCount,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    return safeErrorResponse("SERVER_ERROR", "Failed to list customers.", 500, {
      route: "/api/customers",
      err,
    });
  }
}
