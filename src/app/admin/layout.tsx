import React from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/security/admin-auth";
import { recordAuditEvent } from "@/lib/security/audit";
import { AdminNav } from "@/components/admin/AdminNav";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?error=session_expired");
  }

  if (!isAdminUser(user)) {
    await recordAuditEvent({
      action: "admin_access_denied",
      actorId: user.id,
      targetType: "admin_route",
      targetId: "/admin",
      status: "denied",
    });
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-transparent text-pencil font-sans selection:bg-marker selection:text-pencil pb-24">
      <AdminNav adminEmail={user.email ?? "Admin"} />
      <main className="paper-enter max-w-5xl mx-auto px-4 sm:px-6 pt-2 sm:pt-4">
        {children}
      </main>
    </div>
  );
}
