import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "../route";
import { NextRequest } from "next/server";
import { isEncryptedText, decryptText } from "@/lib/security/crypto";
import { resetLocalRateLimits } from "@/lib/security/rate-limit";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockCreateChatCompletion = vi.fn();
const mockCreateWithFallback = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  })),
}));

vi.mock("@/lib/model", () => ({
  createChatCompletionWithFallback: (...args: unknown[]) => mockCreateWithFallback(...args),
}));

describe("POST /api/reminders/draft (API-04 / T-007)", () => {
  const customerId = "c9d8e7f6-5a4b-4c3d-8e2f-1a0b9c8d7e6f";

  beforeEach(() => {
    vi.clearAllMocks();
    resetLocalRateLimits();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    mockCreateWithFallback.mockImplementation(async (params: unknown) => {
      const response = await mockCreateChatCompletion(params);
      return { response, model: "gemini-3.1-flash-lite", usedFallback: false };
    });
  });

  it("returns 401 if user is not authenticated", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });

    const req = new NextRequest("http://localhost/api/reminders/draft", {
      method: "POST",
      body: JSON.stringify({ customer_id: customerId, tone: "friendly" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 422 if payload is invalid", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-123" } },
      error: null,
    });

    const req = new NextRequest("http://localhost/api/reminders/draft", {
      method: "POST",
      body: JSON.stringify({ customer_id: customerId, tone: "aggressive" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(422);
  });

  it("returns 404 if customer is not found", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-123" } },
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "customers") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValueOnce({ data: null, error: null }),
            }),
          }),
        };
      }
      return {};
    });

    const req = new NextRequest("http://localhost/api/reminders/draft", {
      method: "POST",
      body: JSON.stringify({ customer_id: customerId, tone: "friendly" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(404);
  });

  it("returns 422 if customer has no outstanding balance (balance <= 0)", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-123" } },
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "customers") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValueOnce({
                data: { id: customerId, store_id: "s1", name: "Mang Jose" },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "entries") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({ range: vi.fn().mockResolvedValueOnce({
                  data: [
                    { id: "credit", amount: 50.0, entry_type: "credit", confirmed_by_user: true, created_at: "2020-01-01T00:00:00Z" },
                    { id: "payment", amount: 50.0, entry_type: "payment", confirmed_by_user: true, created_at: "2020-01-02T00:00:00Z" },
                  ],
                  error: null,
                }) }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const req = new NextRequest("http://localhost/api/reminders/draft", {
      method: "POST",
      body: JSON.stringify({ customer_id: customerId, tone: "friendly" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("NO_OUTSTANDING_BALANCE");
  });

  it("calls model and saves draft to reminders table on successful tool call", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-123" } },
      error: null,
    });

    const mockInsert = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValueOnce({
          data: {
            id: "rem-1",
            customer_id: customerId,
            tone: "friendly",
            message: "Magandang araw po Aling Nena! Paalala po sa utang na ₱36.00.",
            model: "gemini-3.1-flash-lite",
            created_at: "2026-10-28T12:00:00Z",
          },
          error: null,
        }),
      }),
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "customers") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValueOnce({
                data: { id: customerId, store_id: "s1", name: "Aling Nena" },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "entries") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({ range: vi.fn().mockResolvedValueOnce({
                  data: [
                    { id: "credit", item: "3 Lucky Me", amount: 36.0, entry_type: "credit", confirmed_by_user: true, created_at: "2020-01-01T00:00:00Z" },
                  ],
                  error: null,
                }) }),
              }),
            }),
          }),
        };
      }
      if (table === "reminders") {
        return {
          insert: mockInsert,
        };
      }
      return {};
    });

    mockCreateChatCompletion.mockResolvedValueOnce({
      choices: [
        {
          message: {
            tool_calls: [
              {
                id: "tc-1",
                type: "function",
                function: {
                  name: "draft_reminder",
                  arguments: JSON.stringify({
                    message: "Magandang araw po Aling Nena! Paalala po sa utang na ₱36.00.",
                    tone: "friendly",
                  }),
                },
              },
            ],
          },
        },
      ],
    });

    const req = new NextRequest("http://localhost/api/reminders/draft", {
      method: "POST",
      body: JSON.stringify({ customer_id: customerId, tone: "friendly" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reminder.customer_name).toBe("Aling Nena");
    expect(body.reminder.balance).toBe(36.0);
    expect(body.reminder.message).toContain("₱36.00");
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        store_id: "s1",
        customer_id: customerId,
        tone: "friendly",
        model: "gemini-3.1-flash-lite",
      })
    );
    const persistedArg = mockInsert.mock.calls[0][0] as { message: string };
    expect(isEncryptedText(persistedArg.message)).toBe(true);
    expect(decryptText(persistedArg.message, `reminder_msg:s1:${customerId}`)).toContain(
      "₱36.00"
    );
  });
});

