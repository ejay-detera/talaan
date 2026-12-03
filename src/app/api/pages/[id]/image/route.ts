/**
 * Authenticated, Decrypting Notebook Page Image Stream (OWASP A01 / A02 / A04 / A09)
 *
 * Replaces unauthenticated bearer Signed URLs. Every image fetch requires an active
 * Supabase Auth session, passes Postgres RLS on `pages`, enforces rate limiting, and
 * decrypts AES-256-GCM (`TLN1`) encrypted Storage blobs on the server.
 */
import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { decryptBuffer } from "@/lib/security/crypto";
import { detectImageMimeFromBytes } from "@/lib/security/upload";
import { isValidUuid, safeErrorResponse } from "@/lib/security/http";
import {
  checkRateLimit,
  RATE_LIMITS,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit";
import { recordAuditEvent } from "@/lib/security/audit";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest | Request, { params }: RouteParams) {
  const { id } = await params;

  if (!isValidUuid(id)) {
    return safeErrorResponse("INVALID_ID", "Invalid notebook page ID.", 400);
  }

  try {
    const supabase = await createClient();
    const { data: authData } = await supabase.auth.getUser();

    if (!authData?.user) {
      return safeErrorResponse("UNAUTHORIZED", "Authentication required.", 401);
    }

    const limitRes = await checkRateLimit({
      key: `image_read:${authData.user.id}`,
      ...RATE_LIMITS.image_read,
    });
    if (!limitRes.allowed) {
      return rateLimitExceededResponse(limitRes.retryAfterSeconds);
    }

    const { data: page, error: pageError } = await supabase
      .from("pages")
      .select("id, store_id, image_path")
      .eq("id", id)
      .maybeSingle();

    if (pageError || !page || !page.image_path || page.image_path.startsWith("counter/")) {
      return safeErrorResponse("NOT_FOUND", "Notebook image not found.", 404);
    }

    const { data: blob, error: downloadError } = await supabase.storage
      .from("notebook-pages")
      .download(page.image_path);

    if (downloadError || !blob) {
      return safeErrorResponse("NOT_FOUND", "Notebook image unavailable.", 404);
    }

    const rawBytes = Buffer.from(await blob.arrayBuffer());
    const aad = `page:${page.store_id}:${page.id}`;
    const plainBytes = decryptBuffer(rawBytes, aad);
    const detectedMime = detectImageMimeFromBytes(plainBytes) || "image/jpeg";

    void recordAuditEvent(
      {
        action: "page_image_viewed",
        actorId: authData.user.id,
        storeId: page.store_id,
        targetType: "page",
        targetId: page.id,
        status: "success",
      },
      supabase
    );

    return new Response(new Uint8Array(plainBytes), {
      status: 200,
      headers: {
        "Content-Type": detectedMime,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch (err: unknown) {
    return safeErrorResponse("SERVER_ERROR", "Unable to load notebook image.", 500, {
      route: "/api/pages/[id]/image",
      err,
    });
  }
}
