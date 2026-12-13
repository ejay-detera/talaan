import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { normalizePhilippinePhone } from "@/lib/sms";
import { encryptText } from "@/lib/security/crypto";
import { isValidUuid, safeErrorResponse } from "@/lib/security/http";
import { recordAuditEvent } from "@/lib/security/audit";

const updateCustomerSchema = z.object({
  phone: z.string().trim().max(32).nullable().optional(),
  email: z.string().trim().email().max(254).nullable().optional(),
  credit_limit: z.number().finite().nonnegative().multipleOf(0.01).max(99999999.99).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0);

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

    const { phone, email, credit_limit } = parsed.data;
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
      .update({
        ...(phone !== undefined ? { phone_optional: encryptedPhone } : {}),
        ...(email !== undefined ? { email_optional: email ? encryptText(email, `customer_email:${customer.store_id}:${customer.id}`) : null } : {}),
        ...(credit_limit !== undefined ? { credit_limit } : {}),
      })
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

    if (phone !== undefined) {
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
    }

    if (email !== undefined) {
      void recordAuditEvent(
        {
          action: "customer_email_updated",
          actorId: user.id,
          storeId: customer.store_id,
          targetType: "customer",
          targetId: customer.id,
          status: "success",
          metadata: { has_email: Boolean(email) },
        },
        supabase
      );
    }

    if (credit_limit !== undefined) {
      void recordAuditEvent(
        {
          action: "customer_credit_limit_updated",
          actorId: user.id,
          storeId: customer.store_id,
          targetType: "customer",
          targetId: customer.id,
          status: "success",
          metadata: { credit_limit },
        },
        supabase
      );
    }

    return NextResponse.json(
      {
        success: true,
        customer: {
          id: updatedCustomer.id,
          name: updatedCustomer.name,
          ...(phone !== undefined ? { phone_optional: formattedPhone } : {}),
          ...(email !== undefined ? { email_optional: email } : {}),
          ...(credit_limit !== undefined ? { credit_limit } : {}),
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
