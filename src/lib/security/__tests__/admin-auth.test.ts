import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";

const mockGetUser = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockRecordAuditEvent = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
    },
  })),
}));

vi.mock("@/lib/security/audit", () => ({
  recordAuditEvent: (...args: unknown[]) => mockRecordAuditEvent(...args),
}));

import {
  isAdminUser,
  parseAdminEmails,
  requireAdminUser,
  verifyAdminPassword,
} from "../admin-auth";

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-12-08T00:00:00Z",
    email: "owner@talaan.test",
    email_confirmed_at: "2026-12-08T00:00:00Z",
    ...overrides,
  } as User;
}

describe("admin-auth (T-021)", () => {
  const origEmails = process.env.ADMIN_EMAILS;
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ADMIN_EMAILS = "edetera41@gmail.com, backup-admin@talaan.test";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  });

  afterEach(() => {
    if (origEmails !== undefined) process.env.ADMIN_EMAILS = origEmails;
    else delete process.env.ADMIN_EMAILS;
    if (origUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
    else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (origAnon !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origAnon;
    else delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  it("parses ADMIN_EMAILS case-insensitively and ignores blanks", () => {
    expect(parseAdminEmails(" Edetera41@Gmail.com , , OPS@Talaan.test ")).toEqual(
      new Set(["edetera41@gmail.com", "ops@talaan.test"])
    );
  });

  it("allows user with app_metadata.role === 'admin'", () => {
    const user = makeUser({
      email: "other@example.com",
      app_metadata: { role: "admin" },
    });
    expect(isAdminUser(user)).toBe(true);
  });

  it("allows confirmed email listed in ADMIN_EMAILS", () => {
    const user = makeUser({
      email: "EDETERA41@GMAIL.COM",
      email_confirmed_at: "2026-12-08T00:00:00Z",
    });
    expect(isAdminUser(user)).toBe(true);
  });

  it("rejects spoofed user_metadata.role === 'admin' when email is not allowlisted", () => {
    const spoofed = makeUser({
      email: "attacker@example.com",
      app_metadata: {},
      user_metadata: { role: "admin" },
    });
    expect(isAdminUser(spoofed)).toBe(false);
  });

  it("rejects unconfirmed email even when listed in ADMIN_EMAILS", () => {
    const unconfirmed = makeUser({
      email: "edetera41@gmail.com",
      email_confirmed_at: undefined,
      confirmed_at: undefined,
    });
    expect(isAdminUser(unconfirmed)).toBe(false);
  });

  it("fails closed when ADMIN_EMAILS is unset and app_metadata has no admin role", () => {
    delete process.env.ADMIN_EMAILS;
    const user = makeUser({ email: "edetera41@gmail.com" });
    expect(isAdminUser(user)).toBe(false);
  });

  it("returns 401 when requireAdminUser is called unauthenticated", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const res = await requireAdminUser("/api/admin/audit-logs");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(401);
    }
  });

  it("returns 403 and records admin_access_denied for non-admin users", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: makeUser({ email: "merchant@example.com" }) },
    });
    const res = await requireAdminUser("/api/admin/audit-logs");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(403);
      expect(mockRecordAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "admin_access_denied",
          status: "denied",
          targetId: "/api/admin/audit-logs",
        })
      );
    }
  });

  it("verifies admin password against Supabase Auth without persisting session", async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: makeUser({ email: "edetera41@gmail.com" }) },
      error: null,
    });
    const ok = await verifyAdminPassword("edetera41@gmail.com", "ValidPass1234!");
    expect(ok).toBe(true);

    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: null },
      error: { message: "Invalid login credentials" },
    });
    const bad = await verifyAdminPassword("edetera41@gmail.com", "WrongPass");
    expect(bad).toBe(false);
  });
});
