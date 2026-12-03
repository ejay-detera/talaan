import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockCreate = vi.fn();

vi.mock("openai", () => {
  return {
    default: class MockOpenAI {
      apiKey: string;
      baseURL: string;
      constructor(opts: { apiKey: string; baseURL: string }) {
        this.apiKey = opts.apiKey;
        this.baseURL = opts.baseURL;
      }
      chat = {
        completions: {
          create: mockCreate,
        },
      };
    },
  };
});

import {
  getModelClient,
  getActiveModelName,
  getBackupModelName,
  createChatCompletionWithFallback,
} from "../model";

describe("Gemini API Model Client & Backup Failover (SAM Phase 3 — T-020)", () => {
  const origKey = process.env.GEMINI_API_KEY;
  const origModel = process.env.GEMINI_MODEL;
  const origBackup = process.env.GEMINI_BACKUP_MODEL;
  const origBaseUrl = process.env.GEMINI_BASE_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "test-gemini-key";
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_BACKUP_MODEL;
    delete process.env.GEMINI_BASE_URL;
  });

  afterEach(() => {
    if (origKey !== undefined) process.env.GEMINI_API_KEY = origKey;
    else delete process.env.GEMINI_API_KEY;
    if (origModel !== undefined) process.env.GEMINI_MODEL = origModel;
    else delete process.env.GEMINI_MODEL;
    if (origBackup !== undefined) process.env.GEMINI_BACKUP_MODEL = origBackup;
    else delete process.env.GEMINI_BACKUP_MODEL;
    if (origBaseUrl !== undefined) process.env.GEMINI_BASE_URL = origBaseUrl;
    else delete process.env.GEMINI_BASE_URL;
  });

  it("defaults primary to gemini-3.1-flash-lite and backup to gemini-2.5-flash", () => {
    expect(getActiveModelName()).toBe("gemini-3.1-flash-lite");
    expect(getBackupModelName()).toBe("gemini-2.5-flash");

    const info = getModelClient();
    expect(info.provider).toBe("gemini");
    expect(info.model).toBe("gemini-3.1-flash-lite");
    expect(info.backupModel).toBe("gemini-2.5-flash");
  });

  it("fails closed when GEMINI_API_KEY is missing or GEMINI_BASE_URL fails SSRF validation", () => {
    delete process.env.GEMINI_API_KEY;
    expect(() => getModelClient()).toThrow(/currently unavailable/i);

    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.GEMINI_BASE_URL = "https://169.254.169.254/latest/meta-data";
    expect(() => getModelClient()).toThrow(/currently unavailable/i);
  });

  it("uses primary gemini-3.1-flash-lite when healthy", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "ok" } }],
    });

    const res = await createChatCompletionWithFallback({
      messages: [{ role: "user", content: "ping" }],
    });

    expect(res.model).toBe("gemini-3.1-flash-lite");
    expect(res.usedFallback).toBe(false);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gemini-3.1-flash-lite" }),
      undefined
    );
  });

  it("automatically fails over to backup gemini-2.5-flash when primary returns 429/503", async () => {
    mockCreate
      .mockRejectedValueOnce(Object.assign(new Error("429 Quota exceeded"), { status: 429 }))
      .mockResolvedValueOnce({
        choices: [{ message: { content: "backup ok" } }],
      });

    const res = await createChatCompletionWithFallback({
      messages: [{ role: "user", content: "ping" }],
    });

    expect(res.model).toBe("gemini-2.5-flash");
    expect(res.usedFallback).toBe(true);
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(mockCreate.mock.calls[0][0].model).toBe("gemini-3.1-flash-lite");
    expect(mockCreate.mock.calls[1][0].model).toBe("gemini-2.5-flash");
  });

  it("does not trigger backup when aborted via AbortSignal", async () => {
    const controller = new AbortController();
    controller.abort();
    const abortErr = Object.assign(new Error("Aborted"), { name: "AbortError" });
    mockCreate.mockRejectedValueOnce(abortErr);

    await expect(
      createChatCompletionWithFallback(
        { messages: [{ role: "user", content: "ping" }] },
        { signal: controller.signal }
      )
    ).rejects.toThrow(/Aborted/);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});
