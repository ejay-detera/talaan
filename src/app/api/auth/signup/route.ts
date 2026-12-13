import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { recordAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/http";

const signupSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128),
});

function emailDomain(email: string): string | null {
  const parts = email.split("@");
  return parts.length === 2 ? parts[1].toLowerCase() : null;
}

export async function POST(request: Request) {
  const parsed = signupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return safeErrorResponse(
      "BAD_REQUEST",
      "Enter a valid email and a password between 12 and 128 characters.",
      400
    );
  }

  const supabase = await createClient();
  const email = parsed.data.email.trim();
  const domain = emailDomain(email);

  const { data, error } = await supabase.auth.signUp({
    email,
    password: parsed.data.password,
  });

  if (error) {
    void recordAuditEvent(
      {
        action: "auth_signup_failed",
        actorId: null,
        targetType: "auth",
        status: "error",
        metadata: { email_domain: domain },
      },
      supabase
    );
    return safeErrorResponse(
      "SIGNUP_FAILED",
      "Unable to create account. Check your email or password requirements.",
      400
    );
  }

  void recordAuditEvent(
    {
      action: "auth_signup_requested",
      actorId: data.user?.id ?? null,
      targetType: "auth",
      targetId: data.user?.id ?? null,
      status: "success",
      metadata: { email_domain: domain },
    },
    supabase
  );

  return NextResponse.json(
    { success: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
