import { NextRequest, NextResponse } from "next/server";
import { createChatCompletionWithFallback } from "@/lib/model";
import { normalizeNotebookImage } from "@/lib/image";
import { PageExtractionSchema, RetakeRequestSchema } from "@/lib/schemas";
import { EXTRACTION_SYSTEM_PROMPT, EXTRACTION_TOOLS } from "@/lib/prompts/extraction";
import { checkRowDiscrepancy, computePageTotals } from "@/lib/ledger/math";
import { createClient } from "@/lib/supabase/server";
import { persistExtraction } from "@/services/pages";
import { validateUploadedImage } from "@/lib/security/upload";
import { safeErrorResponse } from "@/lib/security/http";
import {
  checkRateLimit,
  RATE_LIMITS,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { recordAuditEvent } from "@/lib/security/audit";
import type { ExtractedRow, ExtractionResponse } from "@/types/ledger";

export const maxDuration = 60; // Allow sufficient time for vision inference

export async function POST(request: NextRequest) {
  const startTime = Date.now();

  try {
    // 1. Authenticate caller and obtain store under Postgres RLS
    const supabase = await createClient();
    const { data: authData } = await supabase.auth.getUser();

    if (!authData?.user) {
      return safeErrorResponse(
        "UNAUTHORIZED",
        "Authentication required to upload a notebook page.",
        401
      );
    }

    // 1b. Rate-limit costly vision extraction (OWASP A04)
    const rateCheck = await checkRateLimit({
      key: `extract:${authData.user.id}`,
      ...RATE_LIMITS.extract,
    });
    if (!rateCheck.allowed) {
      void recordAuditEvent(
        {
          action: "rate_limit_exceeded",
          actorId: authData.user.id,
          targetType: "route",
          targetId: "/api/pages/extract",
          status: "denied",
        },
        supabase
      );
      return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
    }

    let { data: store } = await supabase
      .from("stores")
      .select("id")
      .eq("owner_id", authData.user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!store) {
      const { data: createdStore } = await supabase
        .from("stores")
        .insert({ owner_id: authData.user.id, name: "Aling Nena's Sari-Sari Store" })
        .select("id")
        .single();
      store = createdStore;
    }

    if (!store) {
      return NextResponse.json(
        { error: { code: "STORE_NOT_FOUND", message: "Walang nahanap na tindahan para sa user na ito." } },
        { status: 404 }
      );
    }

    // 2. Validate uploaded file via MIME allowlist & magic bytes (OWASP A03 / A04)
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return safeErrorResponse("BAD_REQUEST", "No image file provided in 'file' field.", 400);
    }

    if (file.size > 10 * 1024 * 1024) {
      return safeErrorResponse("BAD_REQUEST", "Image exceeds the 10 MB size limit.", 400);
    }

    // 3. Validate binary magic headers then pre-process image with sharp
    const inputBuffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadedImage(inputBuffer, file.type);
    if (!validation.ok) {
      return safeErrorResponse("BAD_REQUEST", validation.message, 400);
    }
    const normalized = await normalizeNotebookImage(inputBuffer);
    const base64Data = normalized.buffer.toString("base64");
    const dataUrl = `data:${normalized.mimeType};base64,${base64Data}`;

    // 4-5. Invoke multimodal vision tool completion (Gemini 3.1 primary -> 2.5 backup)
    const { response, model } = await createChatCompletionWithFallback({
      messages: [
        { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Please extract all transaction rows, customer names, items, prices, and any written total from this handwritten notebook or receipt page. Call extract_rows or flag_unreadable.",
            },
            {
              type: "image_url",
              image_url: { url: dataUrl },
            },
          ],
        },
      ],
      tools: EXTRACTION_TOOLS,
      tool_choice: "auto",
      temperature: 0.1,
    });

    const latency_ms = Date.now() - startTime;
    const choice = response.choices[0];
    const message = choice?.message;

    // Check if model called flag_unreadable or extract_rows
    const toolCall = message?.tool_calls?.[0];
    if (toolCall && toolCall.type === "function") {
      const toolName = toolCall.function.name;
      const rawArgs = JSON.parse(toolCall.function.arguments || "{}");

      if (toolName === "flag_unreadable") {
        const retakeData = RetakeRequestSchema.parse(rawArgs);
        const result: ExtractionResponse = {
          status: "retake_requested",
          region: retakeData.region,
          reason: retakeData.reason,
          model,
          latency_ms,
        };

        const pageId = await persistExtraction(
          supabase,
          store.id,
          result,
          normalized.buffer
        );
        result.page_id = pageId;

        void recordAuditEvent(
          {
            action: "page_extract_retake",
            actorId: authData.user.id,
            storeId: store.id,
            targetType: "page",
            targetId: pageId,
            status: "success",
            metadata: { reason: retakeData.reason },
          },
          supabase
        );

        return NextResponse.json(result);
      }

      if (toolName === "extract_rows") {
        const parsed = PageExtractionSchema.parse(rawArgs);

        // Run deterministic ledger arithmetic in TypeScript
        const processedRows: ExtractedRow[] = parsed.rows.map((row) => {
          const line_discrepancy = checkRowDiscrepancy(row.quantity, row.unit_price, row.amount);
          const needs_review = row.confidence < 0.8 || line_discrepancy;

          return {
            customer: row.customer,
            customer_phone: row.customer_phone ?? undefined,
            customer_email: row.customer_email ?? undefined,
            item: row.item,
            quantity: row.quantity,
            unit_price: row.unit_price,
            amount: row.amount,
            entry_type: row.entry_type,
            confidence: row.confidence,
            needs_review,
            line_discrepancy,
          };
        });

        const totals = computePageTotals(processedRows, parsed.written_total);

        const result: ExtractionResponse = {
          status: "needs_review",
          page_date: parsed.page_date,
          written_total: parsed.written_total,
          computed_total: totals.computedTotal,
          has_page_discrepancy: totals.hasPageDiscrepancy,
          discrepancy_diff: totals.discrepancyDiff,
          rows: processedRows,
          model,
          latency_ms,
        };

        const pageId = await persistExtraction(
          supabase,
          store.id,
          result,
          normalized.buffer
        );
        result.page_id = pageId;
        void recordAuditEvent(
          {
            action: "page_extracted",
            actorId: authData.user.id,
            storeId: store.id,
            targetType: "page",
            targetId: pageId,
            status: "success",
            metadata: { outcome: "needs_review", row_count: processedRows.length },
          },
          supabase
        );

        return NextResponse.json(result);
      }
    }

    // Fallback: If model responded in text without explicit tool call, attempt JSON parse
    if (message?.content) {
      try {
        const jsonMatch = message.content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = PageExtractionSchema.parse(JSON.parse(jsonMatch[0]));
          const processedRows: ExtractedRow[] = parsed.rows.map((row) => ({
            customer: row.customer,
            customer_phone: row.customer_phone ?? undefined,
            customer_email: row.customer_email ?? undefined,
            item: row.item,
            quantity: row.quantity,
            unit_price: row.unit_price,
            amount: row.amount,
            entry_type: row.entry_type,
            confidence: row.confidence,
            needs_review: row.confidence < 0.8 || checkRowDiscrepancy(row.quantity, row.unit_price, row.amount),
            line_discrepancy: checkRowDiscrepancy(row.quantity, row.unit_price, row.amount),
          }));

          const totals = computePageTotals(processedRows, parsed.written_total);

          const result: ExtractionResponse = {
            status: "needs_review",
            page_date: parsed.page_date,
            written_total: parsed.written_total,
            computed_total: totals.computedTotal,
            has_page_discrepancy: totals.hasPageDiscrepancy,
            discrepancy_diff: totals.discrepancyDiff,
            rows: processedRows,
            model,
            latency_ms,
          };

          const pageId = await persistExtraction(
            supabase,
            store.id,
            result,
            normalized.buffer
          );
          result.page_id = pageId;

          void recordAuditEvent(
            {
              action: "page_extracted",
              actorId: authData.user.id,
              storeId: store.id,
              targetType: "page",
              targetId: pageId,
              status: "success",
              metadata: { outcome: "needs_review_fallback", row_count: processedRows.length },
            },
            supabase
          );

          return NextResponse.json(result);
        }
      } catch {
        // Fall through to error
      }
    }

    void recordAuditEvent(
      {
        action: "page_extract_failed",
        actorId: authData.user.id,
        storeId: store.id,
        targetType: "page",
        status: "error",
        metadata: { code: "EXTRACTION_FAILED" },
      },
      supabase
    );

    return NextResponse.json(
      {
        error: {
          code: "EXTRACTION_FAILED",
          message: "Model did not return structured rows. Please try retaking the photo.",
        },
      },
      { status: 500 }
    );
  } catch (err: unknown) {
    return safeErrorResponse(
      "SERVER_ERROR",
      "Unable to extract notebook page. Please try again.",
      500,
      { route: "/api/pages/extract", err }
    );
  }
}
