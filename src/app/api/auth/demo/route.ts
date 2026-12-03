import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getClientIp, safeErrorResponse } from "@/lib/security/http";
import {
  checkRateLimit,
  RATE_LIMITS,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { recordAuditEvent } from "@/lib/security/audit";

/**
 * Demo Store Anonymous Sign-In Endpoint (OWASP A04 / A07)
 * Disabled by default in deployed environments; explicitly opt-in via ENABLE_DEMO_AUTH=true.
 */
export async function POST(request?: Request) {
  if (process.env.ENABLE_DEMO_AUTH !== "true") {
    return safeErrorResponse(
      "DEMO_DISABLED",
      "Anonymous demo login is disabled in this environment.",
      403
    );
  }

  const clientIp = request ? getClientIp(request) : "unknown";
  const rateCheck = await checkRateLimit({
    key: `demo_auth:${clientIp}`,
    ...RATE_LIMITS.demo_auth,
  });
  if (!rateCheck.allowed) {
    return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
  }

  const isSupabaseConfigured =
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL?.includes("dummy");

  if (!isSupabaseConfigured) {
    return safeErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Authentication service is not configured.",
      503
    );
  }

  try {
    const supabase = await createClient();

    // 1. Check if caller already has an active session
    let currentUser = (await supabase.auth.getUser()).data?.user ?? null;

    // 2. If not signed in, create a dedicated anonymous user session
    if (!currentUser) {
      const { data: anonData, error: anonError } = await supabase.auth.signInAnonymously({
        options: { data: { full_name: "Aling Nena" } },
      });

      if (anonError || !anonData?.user) {
        return safeErrorResponse(
          "AUTH_ERROR",
          "Unable to create demo store session.",
          500,
          { route: "/api/auth/demo", err: anonError }
        );
      }

      currentUser = anonData.user;
    }

    const userId = currentUser.id;

    // 3. Ensure store exists under the visitor's isolated tenant
    const { data: existingStore } = await supabase
      .from("stores")
      .select("id, name")
      .eq("owner_id", userId)
      .maybeSingle();

    let storeId = existingStore?.id ?? null;

    if (!existingStore) {
      const { data: newStore, error: storeError } = await supabase
        .from("stores")
        .insert({ owner_id: userId, name: "Aling Nena's Sari-Sari Store" })
        .select("id, name")
        .single();

      if (storeError || !newStore) {
        return safeErrorResponse(
          "STORE_INIT_FAILED",
          "Unable to initialize demo store.",
          500,
          { route: "/api/auth/demo", err: storeError }
        );
      }
      storeId = newStore.id;
    }

    void recordAuditEvent(
      {
        action: "demo_auth_used",
        actorId: userId,
        storeId,
        targetType: "auth",
        status: "success",
      },
      supabase
    );

    return NextResponse.json(
      {
        success: true,
        mode: "anonymous_demo",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    return safeErrorResponse(
      "SERVER_ERROR",
      "Failed to sign into demo store.",
      500,
      { route: "/api/auth/demo", err }
    );
  }
}
