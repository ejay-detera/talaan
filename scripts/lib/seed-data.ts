import crypto from "node:crypto";
import { toCentavos, toPesos } from "../../src/lib/ledger/math";

function deterministicUuid(seed: string): string {
  const hex = crypto.createHash("sha256").update(seed).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const STORE_BLUEPRINTS = [
  {
    key: "rosa",
    ownerEmail: "rosa@talaan.test",
    name: "Aling Rosa's Sari-Sari Store",
    customers: ["Mang Jose", "Ate Grace", "Kuya Noel", "Tita Bing"],
  },
  {
    key: "berto",
    ownerEmail: "berto@talaan.test",
    name: "Mang Berto's Corner Store",
    customers: ["Kuya Elmer", "Aling Tessa", "Ate Lani", "Mang Ramon"],
  },
  {
    key: "lorna",
    ownerEmail: "lorna@talaan.test",
    name: "Tindahan ni Ate Lorna",
    customers: ["Nanay Cora", "Kuya Bong", "Ate Marisol", "Mang Tonyo"],
  },
  {
    key: "jun",
    ownerEmail: "jun@talaan.test",
    name: "Kuya Jun's Sari-Sari",
    customers: ["Ate Baby", "Mang Ruben", "Tita Luz", "Kuya Arnel"],
  },
  {
    key: "meding",
    ownerEmail: "meding@talaan.test",
    name: "Nanay Meding's Tindahan",
    customers: ["Aling Nena", "Kuya Dante", "Ate Joy", "Mang Peping"],
  },
] as const;

const ENTRY_TEMPLATES = [
  { item: "Lucky Me Pancit Canton (Chilimansi)", qty: 3, price: 15.0, type: "credit" as const, custIdx: 0 },
  { item: "Kopiko Black Twin Pack", qty: 4, price: 14.0, type: "credit" as const, custIdx: 1 },
  { item: "Silver Swan Toyo 200ml", qty: 1, price: 24.5, type: "credit" as const, custIdx: 2 },
  { item: "Sinandomeng Rice 1kg", qty: 2, price: 54.0, type: "credit" as const, custIdx: 0 },
  { item: "Partial Bayad (Counter)", qty: null, price: 65.0, type: "payment" as const, custIdx: 0 },
  { item: "Century Tuna Flakes in Oil", qty: 2, price: 38.0, type: "credit" as const, custIdx: 3 },
  { item: "Bear Brand Swak Pack", qty: 3, price: 13.0, type: "credit" as const, custIdx: 1 },
  { item: "Coke Mismo 300ml", qty: 2, price: 20.0, type: "cash_sale" as const, custIdx: null },
  { item: "Full Bayad - Utang Settled", qty: null, price: 56.0, type: "payment" as const, custIdx: 1 },
  { item: "Fresh Eggs + Cooking Oil 250ml", qty: 1, price: 82.0, type: "cash_sale" as const, custIdx: null },
] as const;

export function buildSyntheticSeedDataset() {
  const baseDate = new Date("2026-12-01T08:00:00.000Z").getTime();
  const stores: Array<{ id: string; ownerEmail: string; name: string; created_at: string }> = [];
  const customers: Array<{
    id: string;
    store_id: string;
    name: string;
    normalized_name: string;
    synthetic_phone: string | null;
    credit_limit: number;
    created_at: string;
  }> = [];
  const pages: Array<{
    id: string;
    store_id: string;
    image_path: string;
    page_date: string;
    written_total: number;
    computed_total: number;
    has_page_discrepancy: boolean;
    status: "confirmed" | "needs_review";
    model: string;
    latency_ms: number;
    created_at: string;
    confirmed_at: string | null;
  }> = [];
  const entries: Array<{
    id: string;
    page_id: string;
    store_id: string;
    customer_id: string | null;
    extracted_customer_name: string | null;
    item: string;
    quantity: number | null;
    unit_price: number | null;
    amount: number;
    entry_type: "credit" | "payment" | "cash_sale";
    line_discrepancy: boolean;
    confidence: number;
    needs_review: boolean;
    confirmed_by_user: boolean;
    created_at: string;
  }> = [];
  const auditLogs: Array<{
    id: string;
    occurred_at: string;
    store_id: string;
    action: string;
    target_type: string;
    target_id: string;
    status: "success";
    metadata: Record<string, string | number | boolean>;
  }> = [];

  STORE_BLUEPRINTS.forEach((bp, storeIdx) => {
    const storeId = deterministicUuid(`seed-store:${bp.key}`);
    const storeCreated = new Date(baseDate + storeIdx * 86_400_000).toISOString();
    stores.push({ id: storeId, ownerEmail: bp.ownerEmail, name: bp.name, created_at: storeCreated });

    const storeCustomerIds = bp.customers.map((custName, custIdx) => {
      const custId = deterministicUuid(`seed-customer:${bp.key}:${custIdx}`);
      customers.push({
        id: custId,
        store_id: storeId,
        name: custName,
        normalized_name: custName.toLowerCase(),
        synthetic_phone: custIdx < 3 ? `+63917000${storeIdx}${custIdx}00` : null,
        credit_limit: 500 + storeIdx * 100,
        created_at: new Date(baseDate + storeIdx * 86_400_000 + custIdx * 3_600_000).toISOString(),
      });
      return custId;
    });

    for (let pageIdx = 0; pageIdx < 2; pageIdx++) {
      const pageId = deterministicUuid(`seed-page:${bp.key}:${pageIdx}`);
      const isFlaggedReviewPage = storeIdx === 4 && pageIdx === 1;
      const slice = ENTRY_TEMPLATES.slice(pageIdx * 5, pageIdx * 5 + 5);
      const pageTs = new Date(baseDate + (storeIdx * 2 + pageIdx + 1) * 43_200_000).toISOString();

      let sumCentavos = 0;
      slice.forEach((tpl, rowIdx) => {
        const globalIdx = pageIdx * 5 + rowIdx;
        const rawAmount = tpl.qty !== null ? toPesos(Math.round(tpl.qty * toCentavos(tpl.price))) : tpl.price;
        const amount = toPesos(toCentavos(rawAmount + storeIdx * 2));
        const unitPrice = tpl.qty !== null ? toPesos(Math.round(toCentavos(amount) / tpl.qty)) : null;
        const finalAmount = unitPrice !== null && tpl.qty !== null ? toPesos(Math.round(tpl.qty * toCentavos(unitPrice))) : amount;
        sumCentavos += toCentavos(finalAmount);

        const custId = tpl.custIdx !== null ? storeCustomerIds[tpl.custIdx] : null;
        const custName = tpl.custIdx !== null ? bp.customers[tpl.custIdx] : null;
        const entryId = deterministicUuid(`seed-entry:${bp.key}:${globalIdx}`);

        entries.push({
          id: entryId,
          page_id: pageId,
          store_id: storeId,
          customer_id: custId,
          extracted_customer_name: custName,
          item: tpl.item,
          quantity: tpl.qty,
          unit_price: unitPrice,
          amount: finalAmount,
          entry_type: tpl.type,
          line_discrepancy: false,
          confidence: isFlaggedReviewPage && rowIdx === 4 ? 0.72 : 0.96,
          needs_review: isFlaggedReviewPage && rowIdx === 4,
          confirmed_by_user: !isFlaggedReviewPage,
          created_at: new Date(Date.parse(pageTs) + rowIdx * 60_000).toISOString(),
        });
      });

      const computedTotal = toPesos(sumCentavos);
      const writtenTotal = isFlaggedReviewPage ? toPesos(sumCentavos + 1500) : computedTotal;

      pages.push({
        id: pageId,
        store_id: storeId,
        image_path: `counter/seed-${bp.key}-page-${pageIdx + 1}.enc`,
        page_date: pageTs.slice(0, 10),
        written_total: writtenTotal,
        computed_total: computedTotal,
        has_page_discrepancy: isFlaggedReviewPage,
        status: isFlaggedReviewPage ? "needs_review" : "confirmed",
        model: "gemini-3.1-flash-lite",
        latency_ms: 1450 + storeIdx * 110 + pageIdx * 75,
        created_at: pageTs,
        confirmed_at: isFlaggedReviewPage ? null : new Date(Date.parse(pageTs) + 300_000).toISOString(),
      });

      auditLogs.push({
        id: deterministicUuid(`seed-audit:${bp.key}:${pageIdx}`),
        occurred_at: new Date(Date.parse(pageTs) + 305_000).toISOString(),
        store_id: storeId,
        action: isFlaggedReviewPage ? "page_extracted" : "page_confirmed",
        target_type: "page",
        target_id: pageId,
        status: "success",
        metadata: { entries_count: 5, synthetic_seed: true },
      });
    }
  });

  return { stores, customers, pages, entries, auditLogs };
}
