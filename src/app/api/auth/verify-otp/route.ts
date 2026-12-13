import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { recordAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/http";

const otpSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("verify"),
    email: z.string().trim().email().max(254),
    token: z.string().trim().regex(/^\d{6,8}$/),
  }),
  z.object({
    action: z.literal("resend"),
    email: z.string().trim().email().max(254),
  }),
]);

function emailDomain(email: string): string | null {
  const parts = email.split("@");
  return parts.length === 2 ? parts[1].toLowerCase() : null;
}

export async function POST(request: Request) {
  const parsed = otpSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return safeErrorResponse(
      "BAD_REQUEST",
      "Please enter the verification code sent to your email.",
      400
    );
  }

  const supabase = await createClient();
  const email = parsed.data.email.trim();
  const domain = emailDomain(email);

  if (parsed.data.action === "resend") {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
    });

    if (error) {
      return safeErrorResponse("RESEND_FAILED", "Failed to resend code. Please retry.", 400);
    }

    void recordAuditEvent(
      {
        action: "auth_signup_requested",
        targetType: "auth",
        status: "success",
        metadata: { resend: true, email_domain: domain },
      },
      supabase
    );

    return NextResponse.json(
      { success: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const verifyRes = await supabase.auth.verifyOtp({
    email,
    token: parsed.data.token,
    type: "signup",
  });

  let verifiedUser = verifyRes.data?.user ?? null;
  if (verifyRes.error) {
    const fallbackRes = await supabase.auth.verifyOtp({
      email,
      token: parsed.data.token,
      type: "email",
    });

    if (fallbackRes.error) {
      void recordAuditEvent(
        {
          action: "auth_otp_failed",
          targetType: "auth",
          status: "denied",
          metadata: { email_domain: domain },
        },
        supabase
      );
      return safeErrorResponse(
        "OTP_INVALID",
        "Invalid or expired verification code.",
        400
      );
    }
    verifiedUser = fallbackRes.data?.user ?? null;
  }

  const isAdmin = verifiedUser?.app_metadata?.role === "admin";
  void recordAuditEvent(
    {
      action: "auth_otp_verified",
      actorId: verifiedUser?.id ?? null,
      targetType: "auth",
      targetId: verifiedUser?.id ?? null,
      status: "success",
      metadata: { email_domain: domain },
    },
    supabase
  );

  return NextResponse.json(
    { redirectTo: isAdmin ? "/admin" : "/dashboard" },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
