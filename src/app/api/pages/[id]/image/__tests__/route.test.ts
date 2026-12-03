import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "../route";
import { encryptBuffer } from "@/lib/security/crypto";
import { resetLocalRateLimits } from "@/lib/security/rate-limit";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockStorageDownload = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    storage: {
      from: vi.fn(() => ({
        download: mockStorageDownload,
      })),
    },
  })),
}));

describe("GET /api/pages/[id]/image (OWASP A01 / A02 — T-014)", () => {
  const pageId = "11111111-2222-3333-4444-555555555555";
  const storeId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const jpegHeader = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ]);

  beforeEach(() => {
    vi.clearAllMocks();
    resetLocalRateLimits();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it("returns 400 for non-UUID page ID", async () => {
    const res = await GET(new Request("http://localhost/api/pages/bad/image"), {
      params: Promise.resolve({ id: "bad-id" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const res = await GET(new Request(`http://localhost/api/pages/${pageId}/image`), {
      params: Promise.resolve({ id: pageId }),
    });
    expect(res.status).toBe(401);
  });

  it("decrypts AES-256-GCM encrypted Storage blob and returns image/jpeg with no-store", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: "user-1" } } });
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValueOnce({
            data: { id: pageId, store_id: storeId, image_path: `${storeId}/${pageId}.enc` },
            error: null,
          }),
        }),
      }),
    });

    const encrypted = encryptBuffer(jpegHeader, `page:${storeId}:${pageId}`);
    mockStorageDownload.mockResolvedValueOnce({
      data: new Blob([new Uint8Array(encrypted)]),
      error: null,
    });

    const res = await GET(new Request(`http://localhost/api/pages/${pageId}/image`), {
      params: Promise.resolve({ id: pageId }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");

    const returnedBytes = Buffer.from(await res.arrayBuffer());
    expect(returnedBytes.equals(jpegHeader)).toBe(true);
  });
});
