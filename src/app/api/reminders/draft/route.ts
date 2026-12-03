import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { DraftReminderRequestSchema, ReminderDraftSchema } from "@/lib/schemas";
import { computeCustomerBalance, toCentavos } from "@/lib/ledger/math";
import { validateAnswerWithGuard } from "@/lib/ask/guard";
import { getModelClient } from "@/lib/model";
import { REMINDER_SYSTEM_PROMPT, REMINDER_TOOLS } from "@/lib/prompts/reminder";
import { encryptText } from "@/lib/security/crypto";
import { safeErrorResponse } from "@/lib/security/http";
import {
  checkRateLimit,
  RATE_LIMITS,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { recordAuditEvent } from "@/lib/security/audit";

function buildDeterministicTemplate(
  customerName: string,
  balance: number,
  tone: "friendly" | "firm"
): string {
  const safeName = customerName.slice(0, 40);
  return tone === "friendly"
    ? `Magandang araw po ${safeName}! Paalala lang po sa inyong listahan sa tindahan na ₱${balance.toFixed(2)}. Salamat po!`
    : `Magandang araw po ${safeName}. Paalala ukol sa balanse na ₱${balance.toFixed(2)} sa tindahan. Paki-settle po agad. Salamat!`;
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    // 1. Authenticate store owner
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) {
      return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);
    }

    // 1b. Rate limit LLM reminder generation (OWASP A04)
    const rateCheck = await checkRateLimit({
      key: `draft_reminder:${authData.user.id}`,
      ...RATE_LIMITS.draft_reminder,
    });
    if (!rateCheck.allowed) {
      void recordAuditEvent(
        {
          action: "rate_limit_exceeded",
          actorId: authData.user.id,
          targetType: "route",
          targetId: "/api/reminders/draft",
          status: "denied",
        },
        supabase
      );
      return rateLimitExceededResponse(rateCheck.retryAfterSeconds);
    }

    // 2. Validate request body
    const rawBody = await request.json().catch(() => null);
    const parseResult = DraftReminderRequestSchema.safeParse(rawBody);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid reminder request payload.",
            details: parseResult.error.flatten(),
          },
        },
        { status: 422, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { customer_id, tone } = parseResult.data;

    // 3. Fetch customer under Postgres RLS
    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select("id, store_id, name")
      .eq("id", customer_id)
      .maybeSingle();

    if (customerError || !customer) {
      return safeErrorResponse("NOT_FOUND", "Customer not found.", 404);
    }

    // 4. Fetch confirmed ledger entries for customer
    const { data: entries, error: entriesError } = await supabase
      .from("entries")
      .select("item, amount, entry_type, confirmed_by_user")
      .eq("customer_id", customer_id)
      .eq("confirmed_by_user", true)
      .order("created_at", { ascending: true });

    if (entriesError) {
      return safeErrorResponse(
        "SERVER_ERROR",
        "Failed to read customer ledger entries.",
        500,
        { route: "/api/reminders/draft", err: entriesError }
      );
    }

    // 5. Deterministic balance computation
    const balanceInfo = computeCustomerBalance(
      (entries || []).map((e) => ({
        amount: Number(e.amount),
        entry_type: e.entry_type,
        confirmed_by_user: true,
      }))
    );

    if (balanceInfo.balance <= 0) {
      return safeErrorResponse(
        "NO_OUTSTANDING_BALANCE",
        `Customer ${customer.name} has no outstanding balance (₱${balanceInfo.balance.toFixed(2)}).`,
        422
      );
    }

    // 6. Assemble context for model (zero LLM arithmetic)
    const creditEntries = (entries || []).filter((e) => e.entry_type === "credit");
    const allowedCentavos = [
      toCentavos(balanceInfo.balance),
      ...creditEntries.map((e) => toCentavos(Number(e.amount))),
    ];

    const unpaidItems = creditEntries
      .map((e) => `${e.item} (₱${Number(e.amount).toFixed(2)})`)
      .slice(-5)
      .join(", ");

    const userPrompt = `Draft a concise ${tone} Taglish payment reminder for customer '${customer.name}'.
Outstanding balance: ₱${balanceInfo.balance.toFixed(2)}
Recent unpaid purchases: ${unpaidItems || "listahan sa tindahan"}
Target tone: ${tone === "friendly" ? "friendly (Malumanay / Polite & Friendly)" : "firm (Pormal / Direct & Respectful)"}
SMS Limit: The message MUST be strictly 160 characters or fewer.`;

    // 7. Call model via unified client with deterministic guard & fallback (OWASP A03)
    let draftedMessage = "";
    let usedModel = "template-fallback";

    try {
      const { client, model } = getModelClient();
      usedModel = model;

      const response = await client.chat.completions.create({
        model,
        messages: [
          { role: "system", content: REMINDER_SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        tools: REMINDER_TOOLS,
        tool_choice: "auto",
        temperature: 0.3,
      });

      const choice = response.choices?.[0];
      const toolCall = choice?.message?.tool_calls?.[0];

      if (toolCall && toolCall.type === "function") {
        const rawArgs = JSON.parse(toolCall.function.arguments || "{}");
        const parsedDraft = ReminderDraftSchema.parse(rawArgs);
        draftedMessage = parsedDraft.message;
      } else if (choice?.message?.content?.trim()) {
        const parsedDraft = ReminderDraftSchema.parse({
          message: choice.message.content.trim(),
          tone,
        });
        draftedMessage = parsedDraft.message;
      }

      // Deterministic Hallucination & Prompt-Injection Guard on drafted amounts + 160-char cap
      const guard = validateAnswerWithGuard(draftedMessage, allowedCentavos);
      if (!guard.ok || draftedMessage.length > 160) {
        draftedMessage = buildDeterministicTemplate(
          customer.name,
          balanceInfo.balance,
          tone
        );
        usedModel = "template-fallback";
      }
    } catch {
      draftedMessage = buildDeterministicTemplate(
        customer.name,
        balanceInfo.balance,
        tone
      );
      usedModel = "template-fallback";
    }

    if (!draftedMessage) {
      draftedMessage = buildDeterministicTemplate(
        customer.name,
        balanceInfo.balance,
        tone
      );
    }

    // 8. Encrypt reminder message at rest with AES-256-GCM before saving (OWASP A02)
    const encryptedMessage = encryptText(
      draftedMessage,
      `reminder_msg:${customer.store_id}:${customer.id}`
    );

    const { data: reminderRow, error: insertError } = await supabase
      .from("reminders")
      .insert({
        store_id: customer.store_id,
        customer_id: customer.id,
        tone,
        message: encryptedMessage,
        model: usedModel,
      })
      .select("id, created_at")
      .single();

    if (insertError) {
      return safeErrorResponse(
        "SERVER_ERROR",
        "Failed to persist reminder draft.",
        500,
        { route: "/api/reminders/draft", err: insertError }
      );
    }

    void recordAuditEvent(
      {
        action: "reminder_drafted",
        actorId: authData.user.id,
        storeId: customer.store_id,
        targetType: "customer",
        targetId: customer.id,
        status: "success",
        metadata: { tone, model: usedModel },
      },
      supabase
    );

    return NextResponse.json(
      {
        reminder: {
          id: reminderRow.id,
          customer_id: customer.id,
          customer_name: customer.name,
          balance: balanceInfo.balance,
          tone,
          message: draftedMessage,
          model: usedModel,
          created_at: reminderRow.created_at,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    return safeErrorResponse("SERVER_ERROR", "Failed to draft reminder.", 500, {
      route: "/api/reminders/draft",
      err,
    });
  }
}
