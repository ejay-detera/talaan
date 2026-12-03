import { expect, it } from "vitest";
import { formatOwedStatement } from "../reminder";

it("itemizes open purchases using their actual FIFO payments", () => {
  const base = { id: "a", item: "Rice", page_date: "2026-11-20", created_at: "2026-11-20T01:00:00Z" };
  expect(formatOwedStatement([
    { ...base, entry_type: "credit", amount: 50 },
    { ...base, id: "b", page_date: "2026-11-21", entry_type: "payment", amount: 15 },
  ], "2026-12-03")).toContain("2026-11-20 | Rice | ₱50.00 − ₱15.00 = ₱35.00");
});
