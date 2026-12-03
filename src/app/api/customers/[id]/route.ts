import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { normalizePhilippinePhone } from "@/lib/sms";
import { encryptText } from "@/lib/security/crypto";
import { isValidUuid, safeErrorResponse } from "@/lib/security/http";
import { recordAuditEvent } from "@/lib/security/audit";

const updateCustomerSchema = z.object({
  phone: z.string().trim().max(32).nullable().optional(),
});

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    if (!isValidUuid(id)) {
      return safeErrorResponse("INVALID_ID", "Valid customer UUID is required.", 400);
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);
    }

    const body = await request.json().catch(() => null);
    const parsed = updateCustomerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "BAD_REQUEST",
            message: "Invalid request payload.",
            details: parsed.error.format(),
          },
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { phone } = parsed.data;
    let formattedPhone: string | null = null;

    if (phone) {
      const normalized = normalizePhilippinePhone(phone);
      if (!normalized) {
        return safeErrorResponse(
          "BAD_REQUEST",
          "Invalid Philippine mobile number. Use 09XXXXXXXXX or +639XXXXXXXXX.",
          400
        );
      }
      formattedPhone = normalized.startsWith("+63")
        ? `0${normalized.slice(3)}`
        : normalized;
    }

    // Verify customer belongs to authenticated user's store
    const { data: customer, error: fetchError } = await supabase
      .from("customers")
      .select("id, store_id, name, phone_optional")
      .eq("id", id)
      .maybeSingle();

    if (fetchError || !customer) {
      return safeErrorResponse("NOT_FOUND", "Customer not found.", 404);
    }

    // Encrypt customer phone at rest with AES-256-GCM bound to tenant + customer ID (OWASP A02)
    const encryptedPhone = formattedPhone
      ? encryptText(formattedPhone, `customer_phone:${customer.store_id}:${customer.id}`)
      : null;

    const { data: updatedCustomer, error: updateError } = await supabase
      .from("customers")
      .update({ phone_optional: encryptedPhone })
      .eq("id", id)
      .select("id, name, phone_optional")
      .single();

    if (updateError || !updatedCustomer) {
      return safeErrorResponse(
        "UPDATE_FAILED",
        "Failed to update customer phone.",
        500,
        { route: "/api/customers/[id]", err: updateError }
      );
    }

    void recordAuditEvent(
      {
        action: "customer_phone_updated",
        actorId: user.id,
        storeId: customer.store_id,
        targetType: "customer",
        targetId: customer.id,
        status: "success",
        metadata: { has_phone: Boolean(formattedPhone) },
      },
      supabase
    );

    return NextResponse.json(
      {
        success: true,
        customer: {
          id: updatedCustomer.id,
          name: updatedCustomer.name,
          phone_optional: formattedPhone,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    return safeErrorResponse("INTERNAL_ERROR", "Failed to update customer.", 500, {
      route: "/api/customers/[id]",
      err,
    });
  }
}
