/**
 * Idempotent 50-Record Synthetic System Seeder
 *
 * Creates 5 synthetic `@talaan.test` stores, 20 customers, 10 notebook pages,
 * 50 ledger entries, and matching audit_logs events.
 * Supports `--clean` to delete synthetic `@talaan.test` records safely.
 */
import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptText } from "@/lib/security/crypto";
import { buildSyntheticSeedDataset } from "./lib/seed-data";

async function findUserByEmail(
  admin: ReturnType<typeof createAdminClient>,
  email: string
): Promise<string | null> {
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw new Error(error.message);
    const match = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (match) return match.id;
    if (data.users.length < 100) break;
    page += 1;
  }
  return null;
}

async function cleanSyntheticSeed(admin: ReturnType<typeof createAdminClient>) {
  const dataset = buildSyntheticSeedDataset();
  const storeIds = dataset.stores.map((s) => s.id);

  await admin.from("entries").delete().in("store_id", storeIds);
  await admin.from("pages").delete().in("store_id", storeIds);
  await admin.from("customers").delete().in("store_id", storeIds);
  await admin.from("stores").delete().in("id", storeIds);

  for (const s of dataset.stores) {
    const uid = await findUserByEmail(admin, s.ownerEmail);
    if (uid) await admin.auth.admin.deleteUser(uid);
  }
  console.log(JSON.stringify({ status: "cleaned", stores_removed: storeIds.length }));
}

async function main() {
  const targetUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "unset";
  console.log(`Target Supabase host: ${new URL(targetUrl).host}`);

  const admin = createAdminClient();
  if (process.argv.includes("--clean")) {
    await cleanSyntheticSeed(admin);
    return;
  }

  const dataset = buildSyntheticSeedDataset();
  const canEncryptPhone = Boolean(process.env.DATA_ENCRYPTION_KEY);
  const ownerIdByStore = new Map<string, string>();

  for (const s of dataset.stores) {
    let uid = await findUserByEmail(admin, s.ownerEmail);
    if (!uid) {
      const { data, error } = await admin.auth.admin.createUser({
        email: s.ownerEmail,
        password: crypto.randomBytes(18).toString("hex"),
        email_confirm: true,
        user_metadata: { synthetic_seed: true },
      });
      if (error || !data.user) throw new Error(`Failed creating ${s.ownerEmail}: ${error?.message}`);
      uid = data.user.id;
    }
    ownerIdByStore.set(s.id, uid);
  }

  const storeRows = dataset.stores.map((s) => ({
    id: s.id,
    owner_id: ownerIdByStore.get(s.id)!,
    name: s.name,
    created_at: s.created_at,
  }));
  const { error: storeErr } = await admin.from("stores").upsert(storeRows, { onConflict: "id" });
  if (storeErr) throw new Error(`stores upsert: ${storeErr.message}`);

  const customerRows = dataset.customers.map((c) => ({
    id: c.id,
    store_id: c.store_id,
    name: c.name,
    normalized_name: c.normalized_name,
    phone_optional:
      canEncryptPhone && c.synthetic_phone
        ? encryptText(c.synthetic_phone, `customer-phone:${c.store_id}:${c.id}`)
        : null,
    credit_limit: c.credit_limit,
    created_at: c.created_at,
  }));
  const { error: custErr } = await admin.from("customers").upsert(customerRows, { onConflict: "id" });
  if (custErr) throw new Error(`customers upsert: ${custErr.message}`);

  const { error: pageErr } = await admin.from("pages").upsert(dataset.pages, { onConflict: "id" });
  if (pageErr) throw new Error(`pages upsert: ${pageErr.message}`);

  const { error: entryErr } = await admin.from("entries").upsert(dataset.entries, { onConflict: "id" });
  if (entryErr) throw new Error(`entries upsert: ${entryErr.message}`);

  const existingIds = new Set(
    ((await admin.from("audit_logs").select("id").in("id", dataset.auditLogs.map((a) => a.id))).data ?? []).map(
      (r) => r.id
    )
  );
  const newAudits = dataset.auditLogs
    .filter((a) => !existingIds.has(a.id))
    .map((a) => ({ ...a, actor_id: ownerIdByStore.get(a.store_id) ?? null }));

  if (newAudits.length > 0) {
    const { error: auditErr } = await admin.from("audit_logs").insert(newAudits);
    if (auditErr) throw new Error(`audit_logs insert: ${auditErr.message}`);
  }

  console.log(
    JSON.stringify({
      status: "ok",
      stores: storeRows.length,
      customers: customerRows.length,
      pages: dataset.pages.length,
      entries: dataset.entries.length,
      audit_logs_inserted: newAudits.length,
    })
  );
}

main().catch((err: unknown) => {
  console.error("seed failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
