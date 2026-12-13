import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { recordAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/http";

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

function emailDomain(email: string): string | null {
  const parts = email.split("@");
  return parts.length === 2 ? parts[1].toLowerCase() : null;
}

export async function POST(request: Request) {
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return safeErrorResponse("BAD_REQUEST", "Enter a valid email address and password.", 400);
  }

  const supabase = await createClient();
  const email = parsed.data.email.trim();
  const domain = emailDomain(email);

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: parsed.data.password,
  });

  if (error || !data?.user) {
    void recordAuditEvent(
      {
        action: "auth_login_failed",
        actorId: null,
        targetType: "auth",
        status: "denied",
        metadata: { email_domain: domain },
      },
      supabase
    );

    return safeErrorResponse(
      "INVALID_CREDENTIALS",
      "Invalid email or password, or email not yet verified.",
      401
    );
  }

  const isAdmin = data.user.app_metadata?.role === "admin";
  void recordAuditEvent(
    {
      action: "auth_login_succeeded",
      actorId: data.user.id,
      targetType: "auth",
      targetId: data.user.id,
      status: "success",
      metadata: { role: isAdmin ? "admin" : "owner", email_domain: domain },
    },
    supabase
  );

  return NextResponse.json(
    {
      role: isAdmin ? "admin" : "owner",
      redirectTo: isAdmin ? "/admin" : "/dashboard",
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
