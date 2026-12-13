import { expect, it } from "vitest";
import { formatOwedStatement, formatOwedReceiptEmail } from "../reminder";

it("itemizes open purchases using their actual FIFO payments", () => {
  const base = { id: "a", item: "Rice", page_date: "2026-11-20", created_at: "2026-11-20T01:00:00Z" };
  expect(formatOwedStatement([
    { ...base, entry_type: "credit", amount: 50 },
    { ...base, id: "b", page_date: "2026-11-21", entry_type: "payment", amount: 15 },
  ], "2026-12-03")).toContain("2026-11-20 | Rice | ₱50.00 − ₱15.00 = ₱35.00");
});

it("builds receipt-style HTML and escaped text for owed balance emails", () => {
  const base = { id: "a", item: "Pancit <Canton>", page_date: "2026-12-13", created_at: "2026-12-13T01:00:00Z" };
  const receipt = formatOwedReceiptEmail({
    storeName: "Aling Nena's Store",
    customerName: "Erron <Suki>",
    rows: [
      { ...base, entry_type: "credit", amount: 140 },
      { ...base, id: "b", entry_type: "payment", amount: 40 },
    ],
    asOf: "2026-12-14",
  });
  expect(receipt).not.toBeNull();
  expect(receipt!.subject).toContain("Aling Nena's Store");
  expect(receipt!.totalCentavos).toBe(10000);
  expect(receipt!.html).toContain("E-RESIBO");
  expect(receipt!.html).toContain("Aling Nena&#39;s Store");
  expect(receipt!.html).toContain("Erron &lt;Suki&gt;");
  expect(receipt!.html).toContain("Pancit &lt;Canton&gt;");
  expect(receipt!.html).toContain("₱100.00");
  expect(receipt!.text).toContain("Total owed: ₱100.00");
});

it("returns null receipt email when customer balance is settled", () => {
  const base = { id: "a", item: "Rice", page_date: "2026-12-13", created_at: "2026-12-13T01:00:00Z" };
  expect(formatOwedReceiptEmail({
    storeName: "Aling Nena's Store",
    customerName: "Erron",
    rows: [
      { ...base, entry_type: "credit", amount: 50 },
      { ...base, id: "b", entry_type: "payment", amount: 50 },
    ],
    asOf: "2026-12-14",
  })).toBeNull();
});
