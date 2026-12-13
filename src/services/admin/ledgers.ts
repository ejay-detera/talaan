import type { SupabaseClient } from "@supabase/supabase-js";
import { toCentavos, toPesos } from "@/lib/ledger/math";
import type { Database } from "@/types/database";

export interface AdminStoreSummary {
  id: string;
  owner_id: string;
  owner_email: string | null;
  name: string;
  customer_count: number;
  page_count: number;
  confirmed_entry_count: number;
  net_utang: number;
  created_at: string;
}

export interface ReadOnlyCustomerItem {
  id: string;
  name: string;
  net_balance: number;
  credit_limit: number | null;
  has_phone: boolean;
  has_email: boolean;
  created_at: string;
}

export interface ReadOnlyPageItem {
  id: string;
  page_date: string | null;
  written_total: number | null;
  computed_total: number;
  has_page_discrepancy: boolean;
  status: string;
  model: string;
  created_at: string;
  confirmed_at: string | null;
}

export interface ReadOnlyEntryItem {
  id: string;
  page_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  item: string;
  quantity: number | null;
  unit_price: number | null;
  amount: number;
  entry_type: "credit" | "payment" | "cash_sale";
  line_discrepancy: boolean;
  needs_review: boolean;
  confirmed_by_user: boolean;
  created_at: string;
}

export interface ReadOnlyStoreLedger {
  store: { id: string; name: string; owner_email: string | null; created_at: string };
  totals: {
    net_utang: number;
    confirmed_credits: number;
    confirmed_payments: number;
    cash_sales: number;
    confirmed_entries: number;
  };
  customers: ReadOnlyCustomerItem[];
  pages: ReadOnlyPageItem[];
  entries: ReadOnlyEntryItem[];
}

async function fetchAll<T>(
  queryFn: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  let offset = 0;
  const step = 1000;
  while (true) {
    const { data, error } = await queryFn(offset, offset + step - 1);
    if (error) throw new Error(error.message);
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < step) break;
    offset += step;
  }
  return rows;
}

async function mapOwnerEmails(admin: SupabaseClient<Database>): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (error) break;
    for (const user of data.users) {
      if (user.email) map.set(user.id, user.email);
    }
    if (data.users.length < 100) break;
    page += 1;
  }
  return map;
}

export async function listAllUserStores(
  admin: SupabaseClient<Database>
): Promise<AdminStoreSummary[]> {
  const [ownerMap, stores, customers, pages, entries] = await Promise.all([
    mapOwnerEmails(admin),
    fetchAll((from, to) =>
      admin.from("stores").select("id, owner_id, name, created_at").order("created_at", { ascending: false }).range(from, to)
    ),
    fetchAll((from, to) => admin.from("customers").select("id, store_id").range(from, to)),
    fetchAll((from, to) => admin.from("pages").select("id, store_id").range(from, to)),
    fetchAll((from, to) =>
      admin.from("entries").select("store_id, amount, unapplied_amount, entry_type, confirmed_by_user").range(from, to)
    ),
  ]);

  const stats = new Map<string, { customers: number; pages: number; confirmed: number; netCentavos: number }>();
  const ensure = (id: string) => {
    let s = stats.get(id);
    if (!s) {
      s = { customers: 0, pages: 0, confirmed: 0, netCentavos: 0 };
      stats.set(id, s);
    }
    return s;
  };

  for (const c of customers) ensure(c.store_id).customers += 1;
  for (const p of pages) ensure(p.store_id).pages += 1;
  for (const e of entries) {
    if (!e.confirmed_by_user) continue;
    const s = ensure(e.store_id);
    s.confirmed += 1;
    const amt = toCentavos(Number(e.amount));
    if (e.entry_type === "credit") s.netCentavos += amt;
    else if (e.entry_type === "payment") s.netCentavos -= amt - toCentavos(Number(e.unapplied_amount ?? 0));
  }

  return stores.map((st) => {
    const s = stats.get(st.id);
    return {
      id: st.id,
      owner_id: st.owner_id,
      owner_email: ownerMap.get(st.owner_id) ?? null,
      name: st.name,
      customer_count: s?.customers ?? 0,
      page_count: s?.pages ?? 0,
      confirmed_entry_count: s?.confirmed ?? 0,
      net_utang: toPesos(s?.netCentavos ?? 0),
      created_at: st.created_at,
    };
  });
}

export async function getReadOnlyStoreLedger(
  admin: SupabaseClient<Database>,
  storeId: string
): Promise<ReadOnlyStoreLedger | null> {
  const { data: storeRow, error: storeErr } = await admin
    .from("stores")
    .select("id, owner_id, name, created_at")
    .eq("id", storeId)
    .maybeSingle();

  if (storeErr) throw new Error(storeErr.message);
  if (!storeRow) return null;

  const [ownerMap, customersRaw, pagesRaw, entriesRaw] = await Promise.all([
    mapOwnerEmails(admin),
    fetchAll((from, to) =>
      admin
        .from("customers")
        .select("id, name, phone_optional, email_optional, credit_limit, created_at")
        .eq("store_id", storeId)
        .order("name", { ascending: true })
        .range(from, to)
    ),
    fetchAll((from, to) =>
      admin
        .from("pages")
        .select("id, page_date, written_total, computed_total, has_page_discrepancy, status, model, created_at, confirmed_at")
        .eq("store_id", storeId)
        .order("created_at", { ascending: false })
        .range(from, to)
    ),
    fetchAll((from, to) =>
      admin
        .from("entries")
        .select("id, page_id, customer_id, extracted_customer_name, item, quantity, unit_price, amount, unapplied_amount, entry_type, line_discrepancy, needs_review, confirmed_by_user, created_at")
        .eq("store_id", storeId)
        .order("created_at", { ascending: false })
        .range(from, to)
    ),
  ]);

  const custBalanceCentavos = new Map<string, number>();
  const custNameById = new Map(customersRaw.map((c) => [c.id, c.name]));
  let creditCentavos = 0;
  let paymentCentavos = 0;
  let cashCentavos = 0;
  let confirmedEntries = 0;

  for (const e of entriesRaw) {
    if (!e.confirmed_by_user) continue;
    confirmedEntries += 1;
    const amt = toCentavos(Number(e.amount));
    if (e.entry_type === "credit") {
      creditCentavos += amt;
      if (e.customer_id) custBalanceCentavos.set(e.customer_id, (custBalanceCentavos.get(e.customer_id) ?? 0) + amt);
    } else if (e.entry_type === "payment") {
      const applied = amt - toCentavos(Number(e.unapplied_amount ?? 0));
      paymentCentavos += applied;
      if (e.customer_id) custBalanceCentavos.set(e.customer_id, (custBalanceCentavos.get(e.customer_id) ?? 0) - applied);
    } else if (e.entry_type === "cash_sale") {
      cashCentavos += amt;
    }
  }

  return {
    store: {
      id: storeRow.id,
      name: storeRow.name,
      owner_email: ownerMap.get(storeRow.owner_id) ?? null,
      created_at: storeRow.created_at,
    },
    totals: {
      net_utang: toPesos(creditCentavos - paymentCentavos),
      confirmed_credits: toPesos(creditCentavos),
      confirmed_payments: toPesos(paymentCentavos),
      cash_sales: toPesos(cashCentavos),
      confirmed_entries: confirmedEntries,
    },
    customers: customersRaw.map((c) => ({
      id: c.id,
      name: c.name,
      net_balance: toPesos(custBalanceCentavos.get(c.id) ?? 0),
      credit_limit: c.credit_limit !== null ? Number(c.credit_limit) : null,
      has_phone: Boolean(c.phone_optional),
      has_email: Boolean(c.email_optional),
      created_at: c.created_at,
    })),
    pages: pagesRaw.map((p) => ({
      id: p.id,
      page_date: p.page_date,
      written_total: p.written_total !== null ? Number(p.written_total) : null,
      computed_total: Number(p.computed_total),
      has_page_discrepancy: p.has_page_discrepancy,
      status: p.status,
      model: p.model,
      created_at: p.created_at,
      confirmed_at: p.confirmed_at,
    })),
    entries: entriesRaw.map((e) => ({
      id: e.id,
      page_id: e.page_id,
      customer_id: e.customer_id,
      customer_name: (e.customer_id ? custNameById.get(e.customer_id) : null) ?? e.extracted_customer_name ?? null,
      item: e.item,
      quantity: e.quantity !== null ? Number(e.quantity) : null,
      unit_price: e.unit_price !== null ? Number(e.unit_price) : null,
      amount: Number(e.amount),
      entry_type: e.entry_type,
      line_discrepancy: e.line_discrepancy,
      needs_review: e.needs_review,
      confirmed_by_user: e.confirmed_by_user,
      created_at: e.created_at,
    })),
  };
}
