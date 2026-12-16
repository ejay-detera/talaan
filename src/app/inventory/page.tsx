import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppHeaderNav } from "@/components/shared/AppHeaderNav";
import { InventoryManager } from "@/components/inventory/InventoryManager";
import { AskDrawer } from "@/components/dashboard/AskDrawer";

export default async function InventoryPage() {
  await connection();
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();

  if (!authData?.user) {
    redirect("/login");
  }

  let { data: store } = await supabase
    .from("stores")
    .select("id, name")
    .eq("owner_id", authData.user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!store) {
    const { data: createdStore } = await supabase
      .from("stores")
      .insert({ owner_id: authData.user.id, name: "Aling Nena's Sari-Sari Store" })
      .select("id, name")
      .single();
    store = createdStore;
  }

  if (!store) {
    redirect("/dashboard");
  }

  const { data: items, error } = await supabase
    .from("store_items")
    .select("store_id, name, normalized_name, unit_price, cost_price, stock_qty")
    .eq("store_id", store.id)
    .order("normalized_name", { ascending: true });

  if (error) throw error;

  return (
    <div className="flex-1 flex flex-col bg-transparent text-pencil font-sans selection:bg-marker selection:text-pencil pb-32 sm:pb-36">
      <AppHeaderNav storeName={store.name} activeTab="inventory" />

      <main className="paper-enter max-w-5xl mx-auto w-full px-4 sm:px-6 pt-2 sm:pt-4 space-y-5">
        <header>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-pencil">
            Store Inventory
          </h1>
          <p className="text-sm text-muted mt-1">
            Retail prices, wholesale costs, and stock counts for {store.name}.
          </p>
        </header>

        <InventoryManager storeId={store.id} initialItems={items ?? []} />
      </main>

      <AskDrawer />
    </div>
  );
}
