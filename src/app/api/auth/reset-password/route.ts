import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { recordAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/http";

const resetSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("request"),
    email: z.string().trim().email().max(254),
  }),
  z.object({
    action: z.literal("update"),
    password: z.string().min(12).max(128),
  }),
]);

export async function POST(request: Request) {
  const parsed = resetSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return safeErrorResponse("BAD_REQUEST", "Invalid password reset payload.", 400);
  }

  const supabase = await createClient();

  if (parsed.data.action === "request") {
    const email = parsed.data.email.trim();
    const origin = request.headers.get("origin") || new URL(request.url).origin;
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/auth/confirm?next=/reset-password`,
    });

    const parts = email.split("@");
    void recordAuditEvent(
      {
        action: "auth_password_reset_requested",
        targetType: "auth",
        status: "success",
        metadata: { email_domain: parts.length === 2 ? parts[1].toLowerCase() : null },
      },
      supabase
    );

    return NextResponse.json(
      {
        success: true,
        message: "If an account matches that email, a password reset link has been sent.",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return safeErrorResponse(
      "RESET_FAILED",
      "Unable to update password. Please request a fresh recovery link.",
      400
    );
  }

  void recordAuditEvent(
    {
      action: "auth_password_updated",
      actorId: user?.id ?? null,
      targetType: "auth",
      targetId: user?.id ?? null,
      status: "success",
    },
    supabase
  );

  return NextResponse.json(
    { success: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
