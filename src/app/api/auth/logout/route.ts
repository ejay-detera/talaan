import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { recordAuditEvent } from "@/lib/security/audit";

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  await supabase.auth.signOut();

  void recordAuditEvent(
    {
      action: "auth_logout",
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
