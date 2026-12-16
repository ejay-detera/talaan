import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { normalizeItemName } from "@/lib/ledger/margin";
import { recordAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/http";

const positivePrice = z.number().finite().positive().multipleOf(0.01).max(99999999.99);
const historyCost = z.number().finite().nonnegative().multipleOf(0.01).max(99999999.99);
const positiveStockQty = z.number().finite().int().min(1).max(1000000);

const catalogWrite = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("item"),
    store_id: z.string().uuid(),
    name: z.string().trim().min(1).max(120),
    unit_price: positivePrice,
    cost_price: positivePrice,
    stock_qty: positiveStockQty,
  }),
  z.object({
    kind: z.literal("items"),
    store_id: z.string().uuid(),
    items: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          unit_price: positivePrice,
          cost_price: positivePrice,
          stock_qty: positiveStockQty,
        })
      )
      .min(1)
      .max(100),
  }),
  z.object({
    kind: z.literal("history"),
    entry_id: z.string().uuid(),
    cost_price: historyCost,
    receipt_reference: z.string().trim().min(1).max(160),
  }),
]);

async function getOwnedStoreId(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data: store } = await supabase
    .from("stores")
    .select("id")
    .eq("owner_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return store?.id ?? null;
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);

  const storeId = await getOwnedStoreId(supabase, user.id);
  if (!storeId) {
    return safeErrorResponse("STORE_NOT_FOUND", "No store found for this account.", 404);
  }

  const { data: items, error } = await supabase
    .from("store_items")
    .select("store_id, name, normalized_name, unit_price, cost_price, stock_qty")
    .eq("store_id", storeId)
    .order("normalized_name", { ascending: true });

  if (error) {
    return safeErrorResponse("FETCH_FAILED", "Unable to load inventory items.", 500, {
      route: "/api/catalog",
      err: error,
    });
  }

  return NextResponse.json(
    { storeId, items: items ?? [] },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);

  const parsed = catalogWrite.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return safeErrorResponse("BAD_REQUEST", "Enter valid item prices, stock count, or receipt reference.", 400);
  }

  if (parsed.data.kind === "item") {
    const { store_id, name, unit_price, cost_price, stock_qty } = parsed.data;
    const normalized_name = normalizeItemName(name);
    const { data: item, error } = await supabase
      .from("store_items")
      .upsert(
        { store_id, name, normalized_name, unit_price, cost_price, stock_qty },
        { onConflict: "store_id,normalized_name" }
      )
      .select("store_id, name, normalized_name, unit_price, cost_price, stock_qty")
      .single();

    if (error || !item) {
      return safeErrorResponse("SAVE_FAILED", "Unable to save inventory item.", 422);
    }

    void recordAuditEvent(
      {
        action: "inventory_item_saved",
        actorId: user.id,
        storeId: store_id,
        targetType: "store_item",
        targetId: normalized_name,
        status: "success",
        metadata: { normalized_name, unit_price, cost_price, stock_qty },
      },
      supabase
    );

    return NextResponse.json({ success: true, item }, { headers: { "Cache-Control": "no-store" } });
  }

  if (parsed.data.kind === "items") {
    const { store_id, items } = parsed.data;
    const deduped = Array.from(
      items
        .reduce(
          (map, item) => {
            const normalized_name = normalizeItemName(item.name);
            if (!normalized_name || map.has(normalized_name)) return map;
            map.set(normalized_name, {
              store_id,
              name: item.name,
              normalized_name,
              unit_price: item.unit_price,
              cost_price: item.cost_price,
              stock_qty: item.stock_qty,
            });
            return map;
          },
          new Map<
            string,
            {
              store_id: string;
              name: string;
              normalized_name: string;
              unit_price: number;
              cost_price: number;
              stock_qty: number;
            }
          >()
        )
        .values()
    );

    const { data: savedItems, error } = await supabase
      .from("store_items")
      .upsert(deduped, { onConflict: "store_id,normalized_name" })
      .select("store_id, name, normalized_name, unit_price, cost_price, stock_qty");

    if (error) {
      return safeErrorResponse("SAVE_FAILED", "Unable to save scanned items to inventory.", 422);
    }

    void recordAuditEvent(
      {
        action: "inventory_item_saved",
        actorId: user.id,
        storeId: store_id,
        targetType: "store_item",
        status: "success",
        metadata: { bulk_count: deduped.length },
      },
      supabase
    );

    return NextResponse.json(
      { success: true, items: savedItems ?? [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const { entry_id, cost_price, receipt_reference } = parsed.data;
  const { error } = await supabase
    .from("entry_costs")
    .upsert({ entry_id, cost_price, receipt_reference });

  if (error) {
    return safeErrorResponse("SAVE_FAILED", "Unable to save the cost for this entry.", 422);
  }

  void recordAuditEvent(
    {
      action: "entry_cost_recorded",
      actorId: user.id,
      targetType: "entry",
      targetId: entry_id,
      status: "success",
      metadata: { cost_price },
    },
    supabase
  );

  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);

  const rawKey = request.nextUrl.searchParams.get("normalized_name") ?? "";
  const normalizedName = normalizeItemName(rawKey);
  if (!normalizedName) {
    return safeErrorResponse("BAD_REQUEST", "Valid inventory item key is required.", 400);
  }

  const storeId = await getOwnedStoreId(supabase, user.id);
  if (!storeId) {
    return safeErrorResponse("STORE_NOT_FOUND", "No store found for this account.", 404);
  }

  const { data: deleted, error } = await supabase
    .from("store_items")
    .delete()
    .eq("store_id", storeId)
    .eq("normalized_name", normalizedName)
    .select("normalized_name, name")
    .maybeSingle();

  if (error || !deleted) {
    return safeErrorResponse("NOT_FOUND", "Inventory item not found.", 404);
  }

  void recordAuditEvent(
    {
      action: "inventory_item_deleted",
      actorId: user.id,
      storeId,
      targetType: "store_item",
      targetId: deleted.normalized_name,
      status: "success",
      metadata: { name: deleted.name },
    },
    supabase
  );

  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
