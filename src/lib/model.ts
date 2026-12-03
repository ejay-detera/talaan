/**
 * Talaan Model Client (SAM Phase 3 — ADR-0006)
 *
 * Powered by Google Gemini API (OpenAI-compatible endpoint):
 * - Primary: `gemini-3.1-flash-lite` (override via GEMINI_MODEL)
 * - Backup:  `gemini-2.5-flash` (override via GEMINI_BACKUP_MODEL)
 *
 * Automatically fails over from Primary to Backup on transient API, quota (429),
 * or availability errors while keeping zero LLM arithmetic and server-only execution.
 */
import OpenAI from "openai";
import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
} from "openai/resources/chat/completions";
import { assertSafeOutboundUrl } from "@/lib/security/http";

export type ModelProvider = "gemini";

export const DEFAULT_GEMINI_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/openai/";
export const DEFAULT_GEMINI_PRIMARY_MODEL = "gemini-3.1-flash-lite";
export const DEFAULT_GEMINI_BACKUP_MODEL = "gemini-2.5-flash";

export function getActiveProvider(): ModelProvider {
  return "gemini";
}

export function getActiveModelName(): string {
  return process.env.GEMINI_MODEL || DEFAULT_GEMINI_PRIMARY_MODEL;
}

export function getBackupModelName(): string {
  return process.env.GEMINI_BACKUP_MODEL || DEFAULT_GEMINI_BACKUP_MODEL;
}

export const activeProvider: ModelProvider = "gemini";
export const activeModelName: string = getActiveModelName();

export function getModelClient(): {
  client: OpenAI;
  model: string;
  backupModel: string;
  provider: ModelProvider;
} {
  if (typeof window !== "undefined") {
    throw new Error("Model client must only execute on the server.");
  }

  const model = getActiveModelName();
  const backupModel = getBackupModelName();
  const baseURL = process.env.GEMINI_BASE_URL || DEFAULT_GEMINI_BASE_URL;
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("The Model is currently unavailable, please try again later.");
  }

  let validatedUrl: URL;
  try {
    validatedUrl = assertSafeOutboundUrl(baseURL);
  } catch {
    throw new Error("The Model is currently unavailable, please try again later.");
  }

  const client = new OpenAI({
    baseURL: validatedUrl.toString(),
    apiKey,
  });

  return { client, model, backupModel, provider: "gemini" };
}

export interface FallbackCompletionResult {
  response: ChatCompletion;
  model: string;
  usedFallback: boolean;
}

/**
 * Invokes Gemini primary model (`gemini-3.1-flash-lite`) and automatically fails over
 * to the backup model (`gemini-2.5-flash`) if the primary call fails (except on user abort).
 */
export async function createChatCompletionWithFallback(
  params: Omit<ChatCompletionCreateParamsNonStreaming, "model">,
  options?: { signal?: AbortSignal }
): Promise<FallbackCompletionResult> {
  const { client, model, backupModel } = getModelClient();

  try {
    const response = await client.chat.completions.create(
      { ...params, model },
      options
    );
    return { response, model, usedFallback: false };
  } catch (primaryErr: unknown) {
    if (
      options?.signal?.aborted ||
      (primaryErr instanceof Error && primaryErr.name === "AbortError") ||
      !backupModel ||
      backupModel === model
    ) {
      throw primaryErr;
    }

    const response = await client.chat.completions.create(
      { ...params, model: backupModel },
      options
    );
    return { response, model: backupModel, usedFallback: true };
  }
}
