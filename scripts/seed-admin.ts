/**
 * Idempotent System Admin Provisioner
 *
 * Reads ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD from `.env` (never committed)
 * and ensures the user exists in Supabase Auth with `app_metadata.role = "admin"`
 * and confirmed email status.
 */
import { createAdminClient } from "@/lib/supabase/admin";

async function main() {
  const email = process.env.ADMIN_SEED_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_SEED_PASSWORD;

  if (!email || !password) {
    throw new Error(
      "Missing ADMIN_SEED_EMAIL or ADMIN_SEED_PASSWORD in environment (.env)."
    );
  }
  if (password.length < 12) {
    throw new Error("ADMIN_SEED_PASSWORD must be at least 12 characters.");
  }

  const admin = createAdminClient();
  let existingUserId: string | null = null;
  let page = 1;

  while (!existingUserId) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw new Error(`Failed listing auth users: ${error.message}`);
    const match = data.users.find((u) => u.email?.toLowerCase() === email);
    if (match) {
      existingUserId = match.id;
      break;
    }
    if (data.users.length < 100) break;
    page += 1;
  }

  if (existingUserId) {
    const { error } = await admin.auth.admin.updateUserById(existingUserId, {
      password,
      email_confirm: true,
      app_metadata: { role: "admin" },
    });
    if (error) throw new Error(`Failed updating admin user: ${error.message}`);
    console.log(JSON.stringify({ status: "updated", email, role: "admin", userId: existingUserId }));
    return;
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role: "admin" },
  });
  if (error || !data.user) {
    throw new Error(`Failed creating admin user: ${error?.message ?? "unknown error"}`);
  }

  console.log(JSON.stringify({ status: "created", email, role: "admin", userId: data.user.id }));
}

main().catch((err: unknown) => {
  console.error("seed:admin failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
