import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { POST } from "../route";
import { resetLocalRateLimits } from "@/lib/security/rate-limit";

const mockGetUser = vi.fn();
const mockSignInAnonymously = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
      signInAnonymously: mockSignInAnonymously,
    },
    from: mockFrom,
  })),
}));

describe("POST /api/auth/demo (OWASP A04 / A07)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLocalRateLimits();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-123";
    process.env.ENABLE_DEMO_AUTH = "true";
  });

  afterEach(() => {
    delete process.env.ENABLE_DEMO_AUTH;
  });

  it("returns 403 DEMO_DISABLED when ENABLE_DEMO_AUTH is not explicitly enabled", async () => {
    delete process.env.ENABLE_DEMO_AUTH;
    const res = await POST(new Request("http://localhost/api/auth/demo", { method: "POST" }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error.code).toBe("DEMO_DISABLED");
    expect(mockSignInAnonymously).not.toHaveBeenCalled();
  });

  it("signs in anonymously, creates store, and returns minimal DTO without raw user", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    mockSignInAnonymously.mockResolvedValueOnce({
      data: { user: { id: "anon-user-1", is_anonymous: true } },
      error: null,
    });

    const selectSingleMock = vi.fn().mockResolvedValueOnce({ data: null, error: null });
    const storeInsertSingle = vi.fn().mockResolvedValueOnce({
      data: { id: "store-1", name: "Aling Nena's Sari-Sari Store" },
      error: null,
    });
    const storeInsertSelect = vi.fn().mockReturnValue({ single: storeInsertSingle });
    const storeInsert = vi.fn().mockReturnValue({ select: storeInsertSelect });

    mockFrom.mockImplementation((table: string) => {
      if (table === "stores") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: selectSingleMock,
            }),
          }),
          insert: storeInsert,
        };
      }
      return {};
    });

    const res = await POST(
      new Request("http://localhost/api/auth/demo", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.10" },
      })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.user).toBeUndefined();
    expect(mockSignInAnonymously).toHaveBeenCalled();
  });

  it("returns sanitized 500 error when signInAnonymously fails", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    mockSignInAnonymously.mockResolvedValueOnce({
      data: { user: null },
      error: { message: "Internal Supabase auth detail" },
    });

    const res = await POST(
      new Request("http://localhost/api/auth/demo", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.11" },
      })
    );
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(json.error.code).toBe("AUTH_ERROR");
    expect(json.error.message).not.toContain("Internal Supabase auth detail");
  });
});
