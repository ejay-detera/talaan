import { type EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { validateSafeRedirect } from "@/lib/security/http";
import { recordAuditEvent } from "@/lib/security/audit";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "email",
  "recovery",
  "invite",
  "email_change",
]);

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const rawNext = searchParams.get("next");

  const isValidType =
    rawType !== null && ALLOWED_OTP_TYPES.has(rawType as EmailOtpType);

  if (token_hash && isValidType) {
    const type = rawType as EmailOtpType;
    const supabase = await createClient();

    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash,
    });

    if (!error) {
      const userRes = await supabase.auth.getUser();
      const user = userRes?.data?.user ?? null;

      // Auto-provision store row if missing for newly confirmed user
      if (user && (type === "signup" || type === "email")) {
        const { data: existingStore } = await supabase
          .from("stores")
          .select("id")
          .eq("owner_id", user.id)
          .maybeSingle();

        if (!existingStore) {
          await supabase.from("stores").insert({
            owner_id: user.id,
            name: "Aling Nena's Sari-Sari Store",
          });
        }
      }

      void recordAuditEvent(
        {
          action: "auth_confirm_succeeded",
          actorId: user?.id ?? null,
          targetType: "auth",
          targetId: user?.id ?? null,
          status: "success",
          metadata: { type },
        },
        supabase
      );

      // Strict same-origin relative redirect validation (OWASP A01)
      const safeNext = validateSafeRedirect(rawNext, request.url, "/dashboard");
      return NextResponse.redirect(new URL(safeNext, request.url));
    }

    void recordAuditEvent(
      {
        action: "auth_confirm_failed",
        targetType: "auth",
        status: "denied",
        metadata: { type },
      },
      supabase
    );
  }

  return NextResponse.redirect(
    new URL("/login?error=invalid_link", request.url)
  );
}
