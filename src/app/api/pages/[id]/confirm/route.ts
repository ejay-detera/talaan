import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ConfirmPageSchema } from "@/lib/schemas";
import { prepareConfirmation } from "@/lib/ledger/confirm";
import { isValidUuid, safeErrorResponse } from "@/lib/security/http";
import { recordAuditEvent } from "@/lib/security/audit";
import { encryptText } from "@/lib/security/crypto";
import { normalizePhilippinePhone } from "@/lib/sms";
import { projectPageStockImpact, type StockAlertsPayload } from "@/lib/ledger/inventory";
import { normalizeItemName } from "@/lib/ledger/margin";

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
      const firstIssue = parseResult.error.issues[0];
      let friendlyMessage = "Invalid confirmation payload.";
      if (firstIssue) {
        if (firstIssue.path[0] === "entries" && typeof firstIssue.path[1] === "number") {
          const rowNum = firstIssue.path[1] + 2;
          friendlyMessage = `Row ${rowNum}: ${firstIssue.message}`;
        } else {
          friendlyMessage = firstIssue.message;
        }
      }
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: friendlyMessage,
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

      void recordAuditEvent(
        {
          action: "page_confirm_failed",
          actorId: authData.user.id,
          storeId: page.store_id,
          targetType: "page",
          targetId: page.id,
          status: "denied",
          metadata: { code },
        },
        supabase
      );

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

      void recordAuditEvent(
        {
          action: "page_confirm_failed",
          actorId: authData.user.id,
          storeId: page.store_id,
          targetType: "page",
          targetId: page.id,
          status: "error",
          metadata: { code: "RPC_ERROR" },
        },
        supabase
      );

      return safeErrorResponse(
        "SERVER_ERROR",
        "Unable to confirm notebook page.",
        500,
        { route: "/api/pages/[id]/confirm", err: rpcError }
      );
    }

    const contactEntries = entries.filter(
      (e) =>
        (e.customer_phone && e.customer_phone.trim().length > 0) ||
        (e.customer_email && e.customer_email.trim().length > 0)
    );

    if (contactEntries.length > 0) {
      const explicitIds = Array.from(
        new Set(contactEntries.map((e) => e.customer_id).filter((cid): cid is string => Boolean(cid)))
      );
      const hasNewCustomerNames = contactEntries.some(
        (e) => !e.customer_id && e.new_customer_name?.trim()
      );

      let query = supabase
        .from("customers")
        .select("id, normalized_name, phone_optional, email_optional")
        .eq("store_id", page.store_id);

      if (!hasNewCustomerNames && explicitIds.length > 0) {
        query = query.in("id", explicitIds);
      }

      const { data: candidateCustomers } = await query;
      const byId = new Map((candidateCustomers ?? []).map((c) => [c.id, c]));
      const byName = new Map(
        (candidateCustomers ?? []).map((c) => [c.normalized_name, c])
      );

      const pendingUpdates = new Map<
        string,
        { phone?: string; email?: string }
      >();

      for (const entry of contactEntries) {
        const cust = entry.customer_id
          ? byId.get(entry.customer_id)
          : entry.new_customer_name
          ? byName.get(entry.new_customer_name.trim().toLowerCase())
          : undefined;
        if (!cust) continue;

        const next = pendingUpdates.get(cust.id) ?? {};
        const rawPhone = entry.customer_phone?.trim();
        if (rawPhone) {
          next.phone = normalizePhilippinePhone(rawPhone) ?? rawPhone;
        }
        const rawEmail = entry.customer_email?.trim().toLowerCase();
        if (rawEmail) {
          next.email = rawEmail;
        }
        if (next.phone || next.email) {
          pendingUpdates.set(cust.id, next);
        }
      }

      for (const [custId, patch] of pendingUpdates.entries()) {
        const updatePayload: { phone_optional?: string; email_optional?: string } = {};
        if (patch.phone) {
          updatePayload.phone_optional = encryptText(
            patch.phone,
            `customer_phone:${page.store_id}:${custId}`
          );
        }
        if (patch.email) {
          updatePayload.email_optional = encryptText(
            patch.email,
            `customer_email:${page.store_id}:${custId}`
          );
        }
        if (Object.keys(updatePayload).length === 0) continue;

        await supabase
          .from("customers")
          .update(updatePayload)
          .eq("id", custId)
          .eq("store_id", page.store_id);

        if (updatePayload.phone_optional) {
          void recordAuditEvent(
            {
              action: "customer_phone_updated",
              actorId: authData.user.id,
              storeId: page.store_id,
              targetType: "customer",
              targetId: custId,
              status: "success",
              metadata: { source: "page_confirm" },
            },
            supabase
          );
        }
        if (updatePayload.email_optional) {
          void recordAuditEvent(
            {
              action: "customer_email_updated",
              actorId: authData.user.id,
              storeId: page.store_id,
              targetType: "customer",
              targetId: custId,
              status: "success",
              metadata: { source: "page_confirm" },
            },
            supabase
          );
        }
      }
    }

    const stockAlerts: StockAlertsPayload = { low: [], negative: [] };
    const deductedKeys = Array.from(
      new Set(
        entries
          .filter((e) => e.entry_type === "credit" || e.entry_type === "cash_sale")
          .map((e) => normalizeItemName(e.item))
          .filter(Boolean)
      )
    );

    if (deductedKeys.length > 0 && page.store_id) {
      const storeItemsChain = supabase.from("store_items") as unknown as {
        select?: (cols: string) => {
          eq?: (col: string, val: string) => {
            in?: (col: string, vals: string[]) => Promise<{
              data: Array<{ name: string; normalized_name: string; stock_qty: number | null }> | null;
              error: unknown;
            }>;
          };
        };
      };
      const eqChain = storeItemsChain?.select?.("name, normalized_name, stock_qty")?.eq?.("store_id", page.store_id);
      if (typeof eqChain?.in === "function") {
        const { data: catalogRows } = await eqChain.in("normalized_name", deductedKeys);
        if (Array.isArray(catalogRows) && catalogRows.length > 0) {
          const impact = projectPageStockImpact(entries, catalogRows);
          for (const item of impact.deductions) {
            await supabase
              .from("store_items")
              .update({ stock_qty: item.nextStock })
              .eq("store_id", page.store_id)
              .eq("normalized_name", item.normalized_name);
          }
          for (const item of impact.low) {
            stockAlerts.low.push({
              normalized_name: item.normalized_name,
              name: item.name,
              stock_qty: item.nextStock,
            });
          }
          for (const item of impact.negative) {
            stockAlerts.negative.push({
              normalized_name: item.normalized_name,
              name: item.name,
              stock_qty: item.nextStock,
            });
          }
          if (impact.deductions.length > 0) {
            void recordAuditEvent(
              {
                action: "inventory_stock_deducted",
                actorId: authData.user.id,
                storeId: page.store_id,
                targetType: "page",
                targetId: page.id,
                status: "success",
                metadata: {
                  deducted_count: impact.deductions.length,
                  low_count: stockAlerts.low.length,
                  negative_count: stockAlerts.negative.length,
                },
              },
              supabase
            );
          }
        }
      }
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

    const responseBody =
      rpcResult && typeof rpcResult === "object"
        ? { ...(rpcResult as Record<string, unknown>), stock_alerts: stockAlerts }
        : { result: rpcResult, stock_alerts: stockAlerts };

    return NextResponse.json(responseBody, {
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
