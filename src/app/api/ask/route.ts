import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { runAskAgent } from "@/lib/ask/agent";
import { safeErrorResponse } from "@/lib/security/http";
import {
  checkRateLimit,
  RATE_LIMITS,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { recordAuditEvent } from "@/lib/security/audit";

export const maxDuration = 60;

const AskRequestSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, "Question is too short.")
    .max(300, "Question must be 300 characters or fewer."),
});

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: authData } = await supabase.auth.getUser();

    if (!authData?.user) {
      return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);
    }

    const rateCheck = await checkRateLimit({
      key: `ask:${authData.user.id}`,
      ...RATE_LIMITS.ask,
    });
    if (!rateCheck.allowed) {
      void recordAuditEvent(
        {
          action: "rate_limit_exceeded",
          actorId: authData.user.id,
          targetType: "route",
          targetId: "/api/ask",
          status: "denied",
        },
        supabase
      );
      return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = AskRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid question format.",
            details: parsed.error.flatten(),
          },
        },
        { status: 422, headers: { "Cache-Control": "no-store" } }
      );
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const event of runAskAgent({
            question: parsed.data.question,
            supabase,
            signal: request.signal,
          })) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          }
        } catch {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                type: "error",
                error: "Unable to process your question right now. Please try again.",
              })}\n\n`
            )
          );
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform, no-store",
        Connection: "keep-alive",
      },
    });
  } catch (err: unknown) {
    return safeErrorResponse("INTERNAL_ERROR", "Internal server error.", 500, {
      route: "/api/ask",
      err,
    });
  }
}
