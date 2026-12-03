import { describe, it, expect, vi, beforeEach } from "vitest";
import { PATCH } from "../route";
import { isEncryptedText, decryptText } from "@/lib/security/crypto";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  })),
}));

describe("PATCH /api/customers/[id]", () => {
  const customerId = "c9d8e7f6-5a4b-4c3d-8e2f-1a0b9c8d7e6f";
  const storeId = "11111111-2222-3333-4444-555555555555";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 INVALID_ID for non-UUID customer ID (OWASP A03)", async () => {
    const req = new Request("http://localhost/api/customers/not-a-uuid", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "09171234567" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "not-a-uuid" }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("INVALID_ID");
  });

  it("returns 401 if unauthenticated", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });

    const req = new Request(`http://localhost/api/customers/${customerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "09171234567" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: customerId }) });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 400 for invalid phone number", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const req = new Request(`http://localhost/api/customers/${customerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "12345" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: customerId }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.message).toContain("Invalid Philippine mobile number");
  });

  it("encrypts customer phone with AES-256-GCM before persisting and returns plaintext", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const maybeSingleMock = vi.fn().mockResolvedValueOnce({
      data: { id: customerId, store_id: storeId, name: "Mang Jose", phone_optional: null },
      error: null,
    });

    let persistedPhone: string | null = null;
    const singleMock = vi.fn().mockImplementation(async () => ({
      data: { id: customerId, name: "Mang Jose", phone_optional: persistedPhone },
      error: null,
    }));

    mockFrom.mockImplementation((table: string) => {
      if (table === "customers") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: maybeSingleMock,
            }),
          }),
          update: vi.fn((payload: { phone_optional: string | null }) => {
            persistedPhone = payload.phone_optional;
            return {
              eq: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  single: singleMock,
                }),
              }),
            };
          }),
        };
      }
      return {};
    });

    const req = new Request(`http://localhost/api/customers/${customerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "09171234567" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: customerId }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.customer.phone_optional).toBe("09171234567");

    // Verify stored DB value is AES-256-GCM ciphertext, not plaintext (OWASP A02)
    expect(persistedPhone).not.toBeNull();
    expect(isEncryptedText(persistedPhone!)).toBe(true);
    expect(persistedPhone).not.toContain("09171234567");
    expect(decryptText(persistedPhone!, `customer_phone:${storeId}:${customerId}`)).toBe(
      "09171234567"
    );
  });
});
