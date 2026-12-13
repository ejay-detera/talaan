import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { formatStoreName } from "@/lib/ledger/formatters";
import { isValidUuid, safeErrorResponse } from "@/lib/security/http";
import { recordAuditEvent } from "@/lib/security/audit";

const updateStoreSchema = z.object({
  name: z.string().trim().min(1).max(100),
  store_id: z.string().uuid().optional(),
});

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);
    }

    const body = await request.json().catch(() => null);
    const parsed = updateStoreSchema.safeParse(body);
    if (!parsed.success) {
      return safeErrorResponse("BAD_REQUEST", "Valid store name is required.", 400);
    }

    const formattedName = formatStoreName(parsed.data.name);
    if (!formattedName) {
      return safeErrorResponse(
        "BAD_REQUEST",
        "Enter a store name before 'Store' (max 80 characters).",
        400
      );
    }

    if (parsed.data.store_id && !isValidUuid(parsed.data.store_id)) {
      return safeErrorResponse("INVALID_ID", "Valid store UUID is required.", 400);
    }

    const storeQuery = supabase
      .from("stores")
      .select("id, name")
      .eq("owner_id", user.id);

    const { data: existing, error: fetchError } = await (parsed.data.store_id
      ? storeQuery.eq("id", parsed.data.store_id).maybeSingle()
      : storeQuery.order("created_at", { ascending: true }).limit(1).maybeSingle());

    if (fetchError || !existing) {
      return safeErrorResponse("NOT_FOUND", "Store not found.", 404);
    }

    const { data: updated, error: updateError } = await supabase
      .from("stores")
      .update({ name: formattedName })
      .eq("id", existing.id)
      .eq("owner_id", user.id)
      .select("id, name")
      .single();

    if (updateError || !updated) {
      return safeErrorResponse("UPDATE_FAILED", "Unable to rename store.", 500, {
        route: "/api/store",
        err: updateError,
      });
    }

    void recordAuditEvent(
      {
        action: "store_name_updated",
        actorId: user.id,
        storeId: updated.id,
        targetType: "store",
        targetId: updated.id,
        status: "success",
      },
      supabase
    );

    return NextResponse.json(
      { success: true, store: updated },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    return safeErrorResponse("SERVER_ERROR", "Unable to update store name.", 500, {
      route: "/api/store",
      err,
    });
  }
}
