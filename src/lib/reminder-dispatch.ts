import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptText } from "@/lib/security/crypto";
import { safeErrorResponse } from "@/lib/security/http";

const reservationSchema = z.object({
  result: z.enum(["created", "submitted", "failed", "unknown", "reserved", "status", "not_found", "no_balance", "limit", "cooldown"]),
  remaining: z.number().int().optional(),
  retry_at: z.string().nullable().optional(),
});

export async function reserveReminder(params: {
  owner: string; customer: string; channel: "sms" | "email"; key?: string; message?: string;
}) {
  const { data, error } = await createAdminClient().rpc("reserve_reminder", {
    p_owner: params.owner, p_customer: params.customer, p_channel: params.channel, p_key: params.key ?? null,
    p_message: params.message ? encryptText(params.message, `sent_reminder:${params.customer}:${params.key}`) : null,
  });
  if (error) throw error;
  return reservationSchema.parse(data);
}

export async function finishReminder(customer: string, key: string, status: "submitted" | "failed" | "unknown") {
  const { error } = await createAdminClient().from("reminder_dispatches")
    .update({ status }).eq("customer_id", customer).eq("id", key).eq("status", "reserved");
  if (error) throw error;
}

export function reminderResponse(reservation: z.infer<typeof reservationSchema>) {
  const { result, remaining, retry_at } = reservation;
  if (result === "submitted") return NextResponse.json({ success: true, remaining, retry_at, message: "Reminder submitted." });
  if (result === "not_found") return safeErrorResponse("NOT_FOUND", "Customer not found.", 404);
  if (result === "no_balance") return safeErrorResponse("NO_BALANCE", "There is no outstanding balance.", 409);
  const message = result === "limit" ? "All three reminders for this balance have been used."
    : result === "cooldown" ? "Wait 10 minutes between reminders."
    : result === "failed" ? "This reminder failed. Start a new send to try again."
    : "The previous send is pending or its outcome is unknown.";
  return NextResponse.json({ error: { code: result.toUpperCase(), message }, remaining, retry_at },
    { status: result === "limit" || result === "cooldown" ? 429 : 409, headers: { "Cache-Control": "no-store" } });
}
