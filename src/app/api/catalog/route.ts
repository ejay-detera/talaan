import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { normalizeItemName } from "@/lib/ledger/margin";
import { safeErrorResponse } from "@/lib/security/http";

const price = z.number().finite().nonnegative().multipleOf(0.01).max(99999999.99);
const catalogWrite = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("item"), store_id: z.string().uuid(), name: z.string().trim().min(1).max(120), unit_price: price, cost_price: price }),
  z.object({ kind: z.literal("history"), entry_id: z.string().uuid(), cost_price: price, receipt_reference: z.string().trim().min(1).max(160) }),
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);
  const parsed = catalogWrite.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return safeErrorResponse("BAD_REQUEST", "Enter valid item prices or a verified receipt reference.", 400);
  const { kind, ...payload } = parsed.data;
  const result = kind === "item" && "name" in payload
    ? await supabase.from("store_items").upsert({ ...payload, normalized_name: normalizeItemName(payload.name) })
    : "entry_id" in payload ? await supabase.from("entry_costs").upsert(payload) : null;
  if (!result || result.error) return safeErrorResponse("SAVE_FAILED", "Unable to save the cost for this store or entry.", 422);
  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
