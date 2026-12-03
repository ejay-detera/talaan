import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { sendCustomerSMS } from "@/lib/sms";
import { decryptText } from "@/lib/security/crypto";
import { safeErrorResponse } from "@/lib/security/http";
import {
  checkRateLimit,
  RATE_LIMITS,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { recordAuditEvent } from "@/lib/security/audit";
import { finishReminder, reminderResponse, reserveReminder } from "@/lib/reminder-dispatch";

const sendSmsSchema = z.object({
  request_id: z.string().uuid().optional(),
  customer_id: z
    .string()
    .trim()
    .regex(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      "Valid customer UUID is required."
    ),
  message: z
    .string()
    .trim()
    .min(1, "Message content is required.")
    .max(160, "Message exceeds maximum length of 160 characters."),
});

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);
    }

    // Enforce strict SMS rate limit to protect gateway credits (OWASP A04)
    const rateCheck = await checkRateLimit({
      key: `send_sms:${user.id}`,
      ...RATE_LIMITS.send_sms,
    });
    if (!rateCheck.allowed) {
      void recordAuditEvent(
        {
          action: "rate_limit_exceeded",
          actorId: user.id,
          targetType: "route",
          targetId: "/api/reminders/send-sms",
          status: "denied",
        },
        supabase
      );
      return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
    }

    const body = await request.json().catch(() => null);
    const parsed = sendSmsSchema.safeParse(body);

    if (!parsed.success) {
      const firstErrorMessage =
        parsed.error.issues?.[0]?.message || "Invalid request payload.";
      return NextResponse.json(
        {
          error: {
            code: "BAD_REQUEST",
            message: firstErrorMessage,
            details: parsed.error.format(),
          },
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { customer_id, message } = parsed.data;

    // Fetch customer and verify existence under RLS
    const { data: customer, error: fetchError } = await supabase
      .from("customers")
      .select("id, name, phone_optional, store_id")
      .eq("id", customer_id)
      .maybeSingle();

    if (fetchError || !customer) {
      return safeErrorResponse("NOT_FOUND", "Customer not found.", 404);
    }

    if (!customer.phone_optional) {
      return safeErrorResponse(
        "PHONE_MISSING",
        `No mobile phone recorded for ${customer.name}.`,
        400
      );
    }

    // Decrypt AES-256-GCM phone number at rest (supports legacy plaintext seamlessly)
    const decryptedPhone = decryptText(
      customer.phone_optional,
      `customer_phone:${customer.store_id}:${customer.id}`
    );

    const key = parsed.data.request_id ?? crypto.randomUUID();
    const reservation = await reserveReminder({ owner: user.id, customer: customer_id, channel: "sms", key, message });
    if (reservation.result !== "created") return reminderResponse(reservation);

    const result = await sendCustomerSMS({
      recipient: decryptedPhone,
      message,
    });

    await finishReminder(customer_id, key, result.success ? "submitted" : result.deliveryUncertain ? "unknown" : "failed");

    if (!result.success) {
      void recordAuditEvent(
        {
          action: "sms_failed",
          actorId: user.id,
          storeId: customer.store_id,
          targetType: "customer",
          targetId: customer.id,
          status: "error",
        },
        supabase
      );
      if (result.deliveryUncertain) return reminderResponse({ ...reservation, result: "unknown" });
      return safeErrorResponse(
        "SMS_GATEWAY_ERROR",
        "The SMS gateway rejected the reminder.",
        502
      );
    }

    void recordAuditEvent(
      {
        action: "sms_sent",
        actorId: user.id,
        storeId: customer.store_id,
        targetType: "customer",
        targetId: customer.id,
        status: "success",
      },
      supabase
    );

    return NextResponse.json(
      {
        success: true,
        remaining: reservation.remaining,
        retry_at: reservation.retry_at,
        message: result.message || "SMS reminder sent successfully.",
        recipient: decryptedPhone,
        customer_name: customer.name,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    return safeErrorResponse(
      "INTERNAL_ERROR",
      "Unable to send SMS reminder.",
      500,
      { route: "/api/reminders/send-sms", err }
    );
  }
}
