import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database";

export interface AuditLogRow {
  id: string;
  occurred_at: string;
  actor_id: string | null;
  store_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  status: "success" | "denied" | "error";
  metadata: Json;
}

export interface AuditLogsQuery {
  page: number;
  limit: number;
  action?: string;
  status?: "success" | "denied" | "error";
  storeId?: string;
  from?: string;
  to?: string;
}

export interface AuditLogsResult {
  logs: AuditLogRow[];
  total: number;
  page: number;
  limit: number;
}

export async function listAuditLogs(
  admin: SupabaseClient<Database>,
  filters: AuditLogsQuery
): Promise<AuditLogsResult> {
  const fromIdx = (filters.page - 1) * filters.limit;
  const toIdx = fromIdx + filters.limit - 1;

  let query = admin
    .from("audit_logs")
    .select(
      "id, occurred_at, actor_id, store_id, action, target_type, target_id, status, metadata",
      { count: "exact" }
    );

  if (filters.action) {
    query = query.eq("action", filters.action);
  }
  if (filters.status) {
    query = query.eq("status", filters.status);
  }
  if (filters.storeId) {
    query = query.eq("store_id", filters.storeId);
  }
  if (filters.from) {
    query = query.gte("occurred_at", `${filters.from}T00:00:00.000Z`);
  }
  if (filters.to) {
    query = query.lte("occurred_at", `${filters.to}T23:59:59.999Z`);
  }

  const { data, count, error } = await query
    .order("occurred_at", { ascending: false })
    .range(fromIdx, toIdx);

  if (error) {
    throw new Error(`Failed loading audit logs: ${error.message}`);
  }

  return {
    logs: (data ?? []) as AuditLogRow[],
    total: count ?? 0,
    page: filters.page,
    limit: filters.limit,
  };
}
