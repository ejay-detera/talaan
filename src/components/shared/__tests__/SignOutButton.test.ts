import { describe, it, expect, vi, beforeEach } from "vitest";

const mockClearOfflineScans = vi.fn();

vi.mock("@/lib/offline-db", () => ({
  clearOfflineScans: () => mockClearOfflineScans(),
}));

import { clearClientSessionCaches } from "../SignOutButton";

describe("clearClientSessionCaches on Sign Out (OWASP A02 / A07 — T-015)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("wipes talaan_* sessionStorage PII keys and offline IndexedDB photo queue", async () => {
    const store = new Map<string, string>([
      ["talaan_ask_messages", JSON.stringify([{ text: "Aling Nena owes ₱500" }])],
      ["talaan_draft_page-1", JSON.stringify({ entries: [] })],
      ["unrelated_key", "keep"],
    ]);

    const mockSessionStorage = {
      get length() {
        return store.size;
      },
      key(i: number) {
        return Array.from(store.keys())[i] ?? null;
      },
      removeItem(k: string) {
        store.delete(k);
      },
    };

    vi.stubGlobal("window", { sessionStorage: mockSessionStorage });

    await clearClientSessionCaches();

    expect(store.has("talaan_ask_messages")).toBe(false);
    expect(store.has("talaan_draft_page-1")).toBe(false);
    expect(store.has("unrelated_key")).toBe(true);
    expect(mockClearOfflineScans).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });
});
