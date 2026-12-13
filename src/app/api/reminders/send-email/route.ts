import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCustomerBalanceDetail } from "@/services/customers";
import { formatOwedReceiptEmail } from "@/lib/ledger/reminder";
import { submitReminderEmail } from "@/lib/email";
import { finishReminder, reminderResponse, reserveReminder } from "@/lib/reminder-dispatch";
import { safeErrorResponse } from "@/lib/security/http";
import { recordAuditEvent } from "@/lib/security/audit";

const requestSchema = z.object({ customer_id: z.string().uuid() }).and(z.union([
  z.object({ preview: z.literal(true) }),
  z.object({ request_id: z.string().uuid(), preview_token: z.string().regex(/^[a-f0-9]{64}$/) }),
]));

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);

    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return safeErrorResponse("BAD_REQUEST", "Invalid email reminder request.", 400);

    const { customer_id } = parsed.data;
    const detail = await getCustomerBalanceDetail(supabase, customer_id);
    if (!detail) return safeErrorResponse("NOT_FOUND", "Customer not found.", 404);

    const storeId = detail.customer.store_id;
    const storeRes = storeId
      ? await supabase.from("stores").select("name").eq("id", storeId).maybeSingle()
      : null;
    const storeName = storeRes?.data?.name || "Talaan Store";

    const receipt = formatOwedReceiptEmail({
      storeName,
      customerName: detail.customer.name || "Suki",
      rows: detail.entries,
    });
    if (!receipt) return safeErrorResponse("NO_BALANCE", "There is no outstanding balance.", 409);

    const email = detail.customer.email_optional;
    if (!email) return safeErrorResponse("EMAIL_MISSING", "Add the customer's email address first.", 400);
    const token = createHash("sha256").update(JSON.stringify([email, receipt.text])).digest("hex");

    const context = { owner: user.id, customer: customer_id, channel: "email" as const };
    if ("preview" in parsed.data) {
      const quota = await reserveReminder(context);
      return NextResponse.json(
        {
          message: receipt.text,
          receipt: {
            storeName: receipt.storeName,
            customerName: receipt.customerName,
            issuedDate: receipt.issuedDate,
            totalFormatted: receipt.totalFormatted,
            items: receipt.items,
          },
          preview_token: token,
          remaining: quota.remaining,
          retry_at: quota.retry_at,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    if (parsed.data.preview_token !== token) return safeErrorResponse("PREVIEW_CHANGED", "The recipient or balance changed. Open a fresh preview before sending.", 409);

    const key = parsed.data.request_id;
    const reservation = await reserveReminder({ ...context, key, message: receipt.text });
    if (reservation.result !== "created") return reminderResponse(reservation);
    const status = await submitReminderEmail(email, receipt.text, {
      subject: receipt.subject,
      html: receipt.html,
    });
    await finishReminder(customer_id, key, status);
    if (status !== "unknown") {
      await recordAuditEvent({ action: status === "submitted" ? "email_sent" : "email_failed", actorId: user.id, storeId,
        targetType: "customer", targetId: customer_id, status: status === "submitted" ? "success" : "error" }, supabase);
    }
    return reminderResponse({ ...reservation, result: status });
  } catch {
    return safeErrorResponse("INTERNAL_ERROR", "Unable to complete the email request. Check its status before retrying.", 500);
  }
}
