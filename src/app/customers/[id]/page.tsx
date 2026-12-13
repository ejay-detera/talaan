import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Phone, AlertCircle, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCustomerBalanceDetail } from "@/services/customers";
import { CustomerBalanceCard } from "@/components/customers/CustomerBalanceCard";
import { CustomerLedgerControls } from "@/components/customers/CustomerLedgerControls";
import { ReminderCard } from "@/components/customers/ReminderCard";
import { CustomerHistoryList } from "@/components/customers/CustomerHistoryList";

interface CustomerDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function CustomerDetailPage({
  params,
}: CustomerDetailPageProps) {
  await connection();
  const { id } = await params;
  if (!id) notFound();

  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();

  if (!authData?.user) {
    redirect("/login");
  }

  const [storeRes, detail] = await Promise.all([
    supabase
      .from("stores")
      .select("name")
      .eq("owner_id", authData.user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    getCustomerBalanceDetail(supabase, id),
  ]);

  if (!detail) {
    notFound();
  }

  const storeName = storeRes.data?.name || "My Store";
  const { customer, balance, total_credit, total_payment, entries, latest_reminder } = detail;
  const hasDebt = balance > 0;
  const isPaid = balance === 0;

  // Format last activity date from entries
  let lastActiveFormatted = "Recent";
  if (entries.length > 0) {
    const latestDate = entries[0].page_date || entries[0].created_at;
    try {
      lastActiveFormatted = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
      }).format(new Date(latestDate));
    } catch {
      lastActiveFormatted = entries[0].page_date || "Recent";
    }
  }

  return (
    <div className="min-h-screen bg-transparent text-pencil font-sans selection:bg-marker selection:text-pencil pb-24 w-full max-w-full min-w-0 overflow-x-hidden">
      {/* Sticky Header matching Image 2 */}
      <header className="sticky top-0 z-20 bg-sheet border-b border-rule px-3 sm:px-6 py-3 sm:py-4 w-full">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2 sm:gap-4">
          {/* Back to Customers link */}
          <Link
            href="/customers"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-pencil hover:text-ink transition-colors p-1 flex-shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Customers</span>
          </Link>

          {/* Customer Title & Status Subtext */}
          <div className="text-center min-w-0 flex-1 px-1">
            <h1 className="font-display font-bold text-base sm:text-2xl text-pencil leading-tight tracking-tight truncate">
              {customer.name}
            </h1>
            <p className="text-[11px] sm:text-xs text-muted font-sans flex items-center justify-center gap-1 sm:gap-1.5 flex-wrap">
              <span>{hasDebt ? "Owing credit" : isPaid ? "Settled" : "Advance payment"}</span>
              <span>&bull;</span>
              <span>Last active: {lastActiveFormatted}</span>
              {customer.phone_optional && (
                <>
                  <span>&bull;</span>
                  <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                    <Phone className="w-2.5 h-2.5" />
                    <span>{customer.phone_optional}</span>
                  </span>
                </>
              )}
            </p>
          </div>

          {/* Status Badge */}
          <div className="flex-shrink-0 text-right">
            <span
              className={`inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold px-2 sm:px-2.5 py-1 rounded-row border whitespace-nowrap ${
                hasDebt
                  ? "bg-[#FDF2F2] text-margin border-margin/40"
                  : isPaid
                  ? "bg-[#EAF5EE] text-paid border-paid/40"
                  : "bg-[#EEF2FC] text-ink border-ink/40"
              }`}
            >
              {hasDebt ? (
                <>
                  <AlertCircle className="w-3 h-3 flex-shrink-0" />
                  <span>Due</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3 h-3 flex-shrink-0" />
                  <span>Settled</span>
                </>
              )}
            </span>
          </div>
        </div>
      </header>

      {/* Main 2-Column Responsive Layout matching Image 2 */}
      <main className="paper-enter max-w-5xl mx-auto px-3 sm:px-6 pt-5 sm:pt-6 space-y-6 w-full max-w-full min-w-0">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Current Balance Card & Transaction History */}
          <div className="lg:col-span-6 space-y-6">
            {/* Current Balance Card with E-Resibo Trigger */}
            <section aria-label="Current Customer Balance">
              <CustomerBalanceCard
                storeName={storeName}
                customerId={customer.id}
                customerName={customer.name}
                phoneOptional={customer.phone_optional}
                creditLimit={customer.credit_limit}
                balance={balance}
                totalCredit={total_credit}
                totalPayment={total_payment}
                entries={entries}
              />
            </section>
            <CustomerLedgerControls customerId={customer.id} creditLimit={customer.credit_limit} entries={entries} />

            {/* Itemized Transaction History Pad */}
            <section aria-label="Transaction History">
              <CustomerHistoryList entries={entries} currentBalance={balance} />
            </section>
          </div>

          {/* Right Column: Pinned Yellow Memo Reminder Note (Matching Image 2) */}
          <div className="lg:col-span-6">
            <section aria-label="Payment Reminder Note">
              <ReminderCard
                customerId={customer.id}
                customerName={customer.name}
                phoneOptional={customer.phone_optional}
                emailOptional={customer.email_optional}
                balance={balance}
                initialDraft={latest_reminder}
              />
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
