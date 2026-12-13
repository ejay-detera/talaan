import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { ExtractionResponse, ReviewEntry, ReviewCustomerCandidate } from "@/types/ledger";
import { findMatchingCustomer } from "@/lib/ledger/match";
import { computeCustomerBalance } from "@/lib/ledger/math";
import { decryptText, encryptBuffer, encryptText } from "@/lib/security/crypto";

function safeDecryptField(value: string | null | undefined, aad: string): string | null {
  if (!value) return null;
  try {
    return decryptText(value, aad);
  } catch {
    return null;
  }
}

function normalizePageDate(raw?: string | null): string {
  const today = new Date().toISOString().split("T")[0];
  if (!raw || !raw.trim()) return today;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? today : parsed.toISOString().split("T")[0];
}

export async function persistExtraction(
  supabase: SupabaseClient<Database>,
  storeId: string,
  result: ExtractionResponse,
  imageBuffer: Buffer
): Promise<string> {
  const pageId = crypto.randomUUID();
  const imagePath = `${storeId}/${pageId}.enc`;
  const encryptedBlob = encryptBuffer(imageBuffer, `page:${storeId}:${pageId}`);

  // 1. Upload AES-256-GCM encrypted image to private storage bucket (OWASP A02 / A08)
  const { error: uploadError } = await supabase.storage
    .from("notebook-pages")
    .upload(imagePath, encryptedBlob, {
      contentType: "application/octet-stream",
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Failed to upload notebook page image: ${uploadError.message}`);
  }

  // 2. Handle retake_requested state
  if (result.status === "retake_requested") {
    const { error: pageError } = await supabase.from("pages").insert({
      id: pageId,
      store_id: storeId,
      image_path: imagePath,
      status: "retake_requested",
      retake_reason: result.reason,
      model: result.model,
      latency_ms: result.latency_ms,
    });

    if (pageError) {
      throw new Error(`Failed to record retake page: ${pageError.message}`);
    }

    return pageId;
  }

  // 3. Handle needs_review state
  const { error: pageError } = await supabase.from("pages").insert({
    id: pageId,
    store_id: storeId,
    image_path: imagePath,
    page_date: normalizePageDate(result.page_date),
    written_total: result.written_total ?? null,
    computed_total: result.computed_total,
    has_page_discrepancy: result.has_page_discrepancy,
    status: "needs_review",
    model: result.model,
    latency_ms: result.latency_ms,
  });

  if (pageError) {
    throw new Error(`Failed to insert review page: ${pageError.message}`);
  }

  // 4. Fetch store's customer candidates for auto-matching
  const { data: storeCustomers } = await supabase
    .from("customers")
    .select("id, name")
    .eq("store_id", storeId);

  const customerCandidates = storeCustomers || [];

  // 5. Bulk insert extracted row entries (staged, unconfirmed)
  if (result.rows && result.rows.length > 0) {
    const entriesToInsert = result.rows.map((row) => {
      const entryId = crypto.randomUUID();
      const match = findMatchingCustomer(row.customer, customerCandidates);
      const phone = row.customer_phone?.trim() || null;
      const email = row.customer_email?.trim().toLowerCase() || null;
      return {
        id: entryId,
        page_id: pageId,
        store_id: storeId,
        customer_id: match ? match.id : null,
        extracted_customer_name: row.customer,
        extracted_customer_phone: phone ? encryptText(phone, `entry_phone:${storeId}:${entryId}`) : null,
        extracted_customer_email: email ? encryptText(email, `entry_email:${storeId}:${entryId}`) : null,
        item: row.item,
        quantity: row.quantity ?? null,
        unit_price: row.unit_price ?? null,
        amount: row.amount,
        entry_type: row.entry_type,
        confidence: row.confidence,
        needs_review: row.needs_review,
        line_discrepancy: row.line_discrepancy,
        confirmed_by_user: false,
      };
    });

    const { error: entriesError } = await supabase.from("entries").insert(entriesToInsert);
    if (entriesError) {
      throw new Error(`Failed to insert page entries: ${entriesError.message}`);
    }
  }

  return pageId;
}

export async function getReviewPage(
  supabase: SupabaseClient<Database>,
  pageId: string
) {
  // Parallel fetch: page metadata and entries
  const [pageRes, entriesRes] = await Promise.all([
    supabase.from("pages").select("*").eq("id", pageId).single(),
    supabase
      .from("entries")
      .select("*")
      .eq("page_id", pageId)
      .order("created_at", { ascending: true }),
  ]);

  if (pageRes.error || !pageRes.data) {
    return null;
  }

  const page = pageRes.data;

  // Fetch store customers and confirmed entries in parallel (image served via authenticated /api/pages/[id]/image)
  const [customersRes, confirmedEntriesRes] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name, phone_optional, email_optional, credit_limit")
      .eq("store_id", page.store_id)
      .order("name", { ascending: true }),
    supabase
      .from("entries")
      .select("id, customer_id, amount, unapplied_amount, entry_type, created_at, confirmed_by_user")
      .eq("confirmed_by_user", true)
      .not("customer_id", "is", null),
  ]);

  const rawCustomers = customersRes.data || [];
  const rawConfirmed = confirmedEntriesRes.data || [];

  const entriesByCustomer = new Map<string, typeof rawConfirmed>();
  for (const entry of rawConfirmed) {
    if (!entry.customer_id) continue;
    const list = entriesByCustomer.get(entry.customer_id) || [];
    list.push(entry);
    entriesByCustomer.set(entry.customer_id, list);
  }

  const now = Date.now();
  const oneDayAgo = now - 24 * 60 * 60 * 1000;

  const customers: ReviewCustomerCandidate[] = rawCustomers.map((c) => {
    const custEntries = entriesByCustomer.get(c.id) || [];
    const balanceInfo = computeCustomerBalance(
      custEntries.map((e) => ({
        amount: Number(e.amount),
        unapplied_amount: e.unapplied_amount,
        entry_type: e.entry_type,
        confirmed_by_user: true,
      }))
    );
    const recentPayments = custEntries
      .filter(
        (e) =>
          e.entry_type === "payment" &&
          e.created_at &&
          new Date(e.created_at).getTime() >= oneDayAgo
      )
      .map((e) => ({
        amount: Number(e.amount),
        created_at: e.created_at,
      }));

    return {
      id: c.id,
      name: c.name,
      phone_optional: safeDecryptField(c.phone_optional, `customer_phone:${page.store_id}:${c.id}`),
      email_optional: safeDecryptField(c.email_optional, `customer_email:${page.store_id}:${c.id}`),
      credit_limit: c.credit_limit,
      current_balance: balanceInfo.balance,
      recent_payments: recentPayments,
    };
  });

  const customerMap = new Map(customers.map((c) => [c.id, c]));

  const entries: ReviewEntry[] = (entriesRes.data || []).map((e) => {
    const linkedCustomer = e.customer_id ? customerMap.get(e.customer_id) : undefined;
    const stagedPhone = safeDecryptField(
      e.extracted_customer_phone,
      `entry_phone:${page.store_id}:${e.id}`
    );
    const stagedEmail = safeDecryptField(
      e.extracted_customer_email,
      `entry_email:${page.store_id}:${e.id}`
    );
    return {
      id: e.id,
      customer_id: e.customer_id,
      extracted_customer_name: e.extracted_customer_name,
      customer_phone: stagedPhone ?? linkedCustomer?.phone_optional ?? null,
      customer_email: stagedEmail ?? linkedCustomer?.email_optional ?? null,
      customer_name:
        linkedCustomer?.name ||
        e.extracted_customer_name ||
        "Walang Pangalan",
      item: e.item,
      quantity: e.quantity,
      unit_price: e.unit_price,
      amount: e.amount,
      entry_type: e.entry_type,
      confidence: e.confidence,
      needs_review: e.needs_review,
      line_discrepancy: e.line_discrepancy,
    };
  });

  const hasStoredPhoto =
    Boolean(page.image_path) && !page.image_path.startsWith("counter/");

  return {
    page,
    entries,
    customers,
    imageUrl: hasStoredPhoto ? `/api/pages/${page.id}/image` : null,
  };
}

export async function listRecentPages(
  supabase: SupabaseClient<Database>,
  limit = 20
) {
  const { data: pages, error } = await supabase
    .from("pages")
    .select("id, page_date, written_total, computed_total, has_page_discrepancy, status, retake_reason, model, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return [];
  }

  return pages || [];
}
