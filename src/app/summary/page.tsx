import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listConfirmedStoreLedgerRows } from "@/services/customers";
import { AppHeaderNav } from "@/components/shared/AppHeaderNav";
import { StoreSummarySheet } from "@/components/summary/StoreSummarySheet";
import { AskDrawer } from "@/components/dashboard/AskDrawer";

export default async function StoreSummaryPage() {
  await connection();
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();

  if (!authData?.user) {
    redirect("/login");
  }

  const storeRes = await supabase
      .from("stores")
      .select("id, name")
      .eq("owner_id", authData.user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

  const storeName = storeRes.data?.name || "My Store";
  const storeId = storeRes.data?.id;
  const [rows, catalog] = storeId ? await Promise.all([
    listConfirmedStoreLedgerRows(supabase, storeId),
    supabase.from("store_items").select("*").eq("store_id", storeId).order("name"),
  ]) : [[], null];
  if (catalog?.error) throw catalog.error;

  return (
    <div className="flex-1 flex flex-col bg-transparent text-pencil font-sans selection:bg-marker selection:text-pencil pb-36 sm:pb-40">
      <AppHeaderNav storeName={storeName} activeTab="summary" />
      <main className="paper-enter max-w-6xl mx-auto w-full px-4 sm:px-6 pt-2 sm:pt-4">
        <StoreSummarySheet storeName={storeName} storeId={storeId} rows={rows} items={catalog?.data ?? []} />
      </main>

      {/* Tanungin si Talaan Floating Action Button (FAB) & Side Panel */}
      <AskDrawer />
    </div>
  );
}

