import { createClient as createSupabaseClient, type User } from "@supabase/supabase-js";
import type { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { recordAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/http";
import type { Database } from "@/types/database";

export function parseAdminEmails(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isAdminUser(user: User | null | undefined): boolean {
  if (!user) return false;
  if (user.app_metadata?.role === "admin") return true;

  const isConfirmed = Boolean(user.email_confirmed_at || user.confirmed_at);
  if (!isConfirmed || !user.email) return false;

  const allowlist = parseAdminEmails(process.env.ADMIN_EMAILS);
  return allowlist.has(user.email.trim().toLowerCase());
}

export type AdminGateResult =
  | { ok: true; user: User }
  | { ok: false; response: NextResponse };

export async function requireAdminUser(routePath: string): Promise<AdminGateResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      response: safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401),
    };
  }

  if (!isAdminUser(user)) {
    await recordAuditEvent({
      action: "admin_access_denied",
      actorId: user.id,
      targetType: "admin_route",
      targetId: routePath,
      status: "denied",
    });

    return {
      ok: false,
      response: safeErrorResponse("FORBIDDEN", "Administrator access required.", 403),
    };
  }

  return { ok: true, user };
}

/**
 * Re-verifies the admin's password against Supabase Auth using an isolated
 * non-persisting client so active SSR cookies remain untouched.
 */
export async function verifyAdminPassword(
  email: string,
  password: string
): Promise<boolean> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes("dummy")) {
    return false;
  }

  const client = createSupabaseClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  return Boolean(!error && data?.user);
}
