import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "../route";
import { encryptText } from "@/lib/security/crypto";
import { resetLocalRateLimits } from "@/lib/security/rate-limit";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockSendCustomerSMS = vi.fn();
const mockReserve = vi.fn();

vi.mock("@/lib/reminder-dispatch", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/reminder-dispatch")>(),
  reserveReminder: (...args: unknown[]) => mockReserve(...args),
  finishReminder: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  })),
}));

vi.mock("@/lib/sms", () => ({
  sendCustomerSMS: vi.fn((...args) => mockSendCustomerSMS(...args)),
}));

describe("POST /api/reminders/send-sms", () => {
  const validCustomerId = "11111111-1111-1111-1111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
    mockReserve.mockResolvedValue({ result: "created", remaining: 2 });
    resetLocalRateLimits();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it("returns 401 if unauthenticated", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });

    const req = new Request("http://localhost/api/reminders/send-sms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: validCustomerId,
        message: "Paalala sa utang",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 if customer has no phone number", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const maybeSingleMock = vi.fn().mockResolvedValueOnce({
      data: { id: validCustomerId, name: "Nanay Cora", phone_optional: null },
      error: null,
    });

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: maybeSingleMock,
        }),
      }),
    });

    const req = new Request("http://localhost/api/reminders/send-sms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: validCustomerId,
        message: "Paalala sa utang",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("PHONE_MISSING");
  });

  it("successfully sends SMS when customer has phone number", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const maybeSingleMock = vi.fn().mockResolvedValueOnce({
      data: { id: validCustomerId, name: "Mang Jose", phone_optional: "09171234567" },
      error: null,
    });

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: maybeSingleMock,
        }),
      }),
    });

    mockSendCustomerSMS.mockResolvedValueOnce({
      success: true,
      message: "Message sent successfully",
    });

    const req = new Request("http://localhost/api/reminders/send-sms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: validCustomerId,
        message: "Paalala sa utang: ₱50.00",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.recipient).toBe("09171234567");
    expect(mockSendCustomerSMS).toHaveBeenCalledWith({
      recipient: "09171234567",
      message: "Paalala sa utang: ₱50.00",
    });
  });

  it("returns 400 if message exceeds 160 characters", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const longMessage = "A".repeat(161);
    const req = new Request("http://localhost/api/reminders/send-sms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: validCustomerId,
        message: longMessage,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("BAD_REQUEST");
    expect(body.error.message).toContain("160");
    expect(mockSendCustomerSMS).not.toHaveBeenCalled();
  });

  it("decrypts AES-256-GCM encrypted customer phone before dispatching SMS (OWASP A02)", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-2" } },
      error: null,
    });

    const storeId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const encryptedPhone = encryptText(
      "09171234567",
      `customer_phone:${storeId}:${validCustomerId}`
    );

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValueOnce({
            data: {
              id: validCustomerId,
              store_id: storeId,
              name: "Mang Jose",
              phone_optional: encryptedPhone,
            },
            error: null,
          }),
        }),
      }),
    });

    mockSendCustomerSMS.mockResolvedValueOnce({
      success: true,
      message: "Sent",
    });

    const req = new Request("http://localhost/api/reminders/send-sms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: validCustomerId,
        message: "Paalala sa utang: ₱50.00",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockSendCustomerSMS).toHaveBeenCalledWith({
      recipient: "09171234567",
      message: "Paalala sa utang: ₱50.00",
    });
  });
});

