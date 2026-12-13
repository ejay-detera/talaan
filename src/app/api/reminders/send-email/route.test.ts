import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ detail: vi.fn(), reserve: vi.fn(), finish: vi.fn(), mail: vi.fn(), audit: vi.fn(), storeName: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: mocks.storeName,
        }),
      }),
    }),
  }),
}));
vi.mock("@/services/customers", () => ({ getCustomerBalanceDetail: mocks.detail }));
vi.mock("@/lib/email", () => ({ submitReminderEmail: mocks.mail }));
vi.mock("@/lib/security/audit", () => ({ recordAuditEvent: mocks.audit }));
vi.mock("@/lib/reminder-dispatch", async (original) => ({
  ...await original<typeof import("@/lib/reminder-dispatch")>(), reserveReminder: mocks.reserve, finishReminder: mocks.finish,
}));

const customerId = "11111111-1111-4111-8111-111111111111";
const requestId = "22222222-2222-4222-8222-222222222222";
const request = (body: object) => new Request("http://localhost/api/reminders/send-email", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customer_id: customerId, ...body }),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.storeName.mockResolvedValue({ data: { name: "Aling Nena's Store" } });
  mocks.detail.mockResolvedValue({ customer: { name: "Erron", email_optional: "customer@example.test", store_id: "store" }, entries: [
    { id: "item", item: "Rice", amount: 10, entry_type: "credit", page_date: "2020-01-01", created_at: "2020-01-01T02:00:00Z" },
  ] });
  mocks.reserve.mockResolvedValue({ result: "status", remaining: 3 });
});

it("sends an itemized receipt preview only to the stored recipient and audits relay acceptance", async () => {
  const preview = await (await POST(request({ preview: true }))).json();
  expect(preview.message).toContain("Total owed: ₱10.00");
  expect(preview.receipt.storeName).toBe("Aling Nena's Store");
  expect(preview.receipt.items).toHaveLength(1);
  expect(mocks.mail).not.toHaveBeenCalled();
  mocks.reserve.mockResolvedValue({ result: "created", remaining: 2 });
  mocks.mail.mockResolvedValue("submitted");
  const result = await POST(request({ request_id: requestId, preview_token: preview.preview_token, to: "other@example.test" }));
  expect(result.status).toBe(200);
  expect(mocks.mail).toHaveBeenCalledWith(
    "customer@example.test",
    preview.message,
    expect.objectContaining({
      subject: expect.stringContaining("Aling Nena's Store"),
      html: expect.stringContaining("E-RESIBO"),
    })
  );
  expect(mocks.finish).toHaveBeenCalledWith(customerId, requestId, "submitted");
  expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "email_sent", storeId: "store" }), expect.anything());
});

it("does not call SMTP during a shared cooldown or after the recipient changes", async () => {
  const preview = await (await POST(request({ preview: true }))).json();
  mocks.reserve.mockResolvedValue({ result: "cooldown", remaining: 2 });
  const attempt = request({ request_id: requestId, preview_token: preview.preview_token });
  expect((await POST(attempt.clone())).status).toBe(429);
  const detail = await mocks.detail();
  mocks.detail.mockResolvedValue({ ...detail, customer: { email_optional: "changed@example.test" } });
  expect((await POST(attempt)).status).toBe(409);
  expect(mocks.mail).not.toHaveBeenCalled();
});

it("audits definite failures and preserves ambiguous attempts for review", async () => {
  const preview = await (await POST(request({ preview: true }))).json();
  const send = () => POST(request({ request_id: requestId, preview_token: preview.preview_token }));
  mocks.reserve.mockResolvedValue({ result: "created", remaining: 2 });
  mocks.mail.mockResolvedValueOnce("failed").mockResolvedValueOnce("unknown");
  expect((await send()).status).toBe(409);
  expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "email_failed" }), expect.anything());
  mocks.audit.mockClear();
  expect((await send()).status).toBe(409);
  expect(mocks.finish).toHaveBeenLastCalledWith(customerId, requestId, "unknown");
  expect(mocks.audit).not.toHaveBeenCalled();
});
