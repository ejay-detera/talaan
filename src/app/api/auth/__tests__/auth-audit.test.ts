import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginPost } from "../login/route";
import { POST as signupPost } from "../signup/route";
import { POST as verifyOtpPost } from "../verify-otp/route";
import { POST as resetPasswordPost } from "../reset-password/route";
import { POST as logoutPost } from "../logout/route";

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  verifyOtp: vi.fn(),
  resend: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  getUser: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signInWithPassword: mocks.signInWithPassword,
      signUp: mocks.signUp,
      verifyOtp: mocks.verifyOtp,
      resend: mocks.resend,
      resetPasswordForEmail: mocks.resetPasswordForEmail,
      updateUser: mocks.updateUser,
      signOut: mocks.signOut,
      getUser: mocks.getUser,
    },
  }),
}));

vi.mock("@/lib/security/audit", () => ({
  recordAuditEvent: mocks.audit,
}));

function reqJson(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Auth audit endpoints", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("POST /api/auth/login logs auth_login_succeeded without password on success", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: { id: "u-1", app_metadata: { role: "owner" } } },
      error: null,
    });

    const res = await loginPost(
      reqJson("http://localhost/api/auth/login", {
        email: "nena@example.com",
        password: "SuperSecretPassword123!",
      })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.redirectTo).toBe("/dashboard");
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth_login_succeeded",
        actorId: "u-1",
        status: "success",
      }),
      expect.anything()
    );
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain("SuperSecretPassword123!");
  });

  it("POST /api/auth/login logs auth_login_failed with denied status on invalid credentials", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { message: "Invalid login credentials" },
    });

    const res = await loginPost(
      reqJson("http://localhost/api/auth/login", {
        email: "nena@example.com",
        password: "WrongPassword123!",
      })
    );

    expect(res.status).toBe(401);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth_login_failed",
        actorId: null,
        status: "denied",
      }),
      expect.anything()
    );
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain("WrongPassword123!");
  });

  it("POST /api/auth/signup logs auth_signup_requested", async () => {
    mocks.signUp.mockResolvedValue({
      data: { user: { id: "u-new" } },
      error: null,
    });

    const res = await signupPost(
      reqJson("http://localhost/api/auth/signup", {
        email: "rosa@example.com",
        password: "StrongPassword123!",
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth_signup_requested",
        actorId: "u-new",
        status: "success",
      }),
      expect.anything()
    );
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain("StrongPassword123!");
  });

  it("POST /api/auth/verify-otp logs auth_otp_verified or auth_otp_failed without OTP token", async () => {
    mocks.verifyOtp.mockResolvedValueOnce({
      data: { user: { id: "u-2", app_metadata: {} } },
      error: null,
    });

    const okRes = await verifyOtpPost(
      reqJson("http://localhost/api/auth/verify-otp", {
        action: "verify",
        email: "nena@example.com",
        token: "123456",
      })
    );

    expect(okRes.status).toBe(200);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth_otp_verified",
        actorId: "u-2",
        status: "success",
      }),
      expect.anything()
    );

    mocks.verifyOtp.mockResolvedValue({ data: { user: null }, error: { message: "Expired" } });
    const badRes = await verifyOtpPost(
      reqJson("http://localhost/api/auth/verify-otp", {
        action: "verify",
        email: "nena@example.com",
        token: "999999",
      })
    );
    expect(badRes.status).toBe(400);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth_otp_failed",
        status: "denied",
      }),
      expect.anything()
    );
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain("123456");
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain("999999");
  });

  it("POST /api/auth/reset-password logs reset request and password update safely", async () => {
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
    const reqRes = await resetPasswordPost(
      reqJson("http://localhost/api/auth/reset-password", {
        action: "request",
        email: "nena@example.com",
      })
    );
    expect(reqRes.status).toBe(200);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth_password_reset_requested",
        status: "success",
      }),
      expect.anything()
    );

    mocks.getUser.mockResolvedValue({ data: { user: { id: "u-1" } } });
    mocks.updateUser.mockResolvedValue({ data: { user: { id: "u-1" } }, error: null });
    const updRes = await resetPasswordPost(
      reqJson("http://localhost/api/auth/reset-password", {
        action: "update",
        password: "NewStrongPassword999!",
      })
    );
    expect(updRes.status).toBe(200);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth_password_updated",
        actorId: "u-1",
        status: "success",
      }),
      expect.anything()
    );
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain("NewStrongPassword999!");
  });

  it("POST /api/auth/logout signs out and logs auth_logout", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u-1" } } });
    mocks.signOut.mockResolvedValue({ error: null });

    const res = await logoutPost();
    expect(res.status).toBe(200);
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth_logout",
        actorId: "u-1",
        status: "success",
      }),
      expect.anything()
    );
  });
});
