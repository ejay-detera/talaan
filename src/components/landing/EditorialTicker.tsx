"use client";

const TICKER_ITEMS = [
  { text: "₱0.00 LLM ARITHMETIC", tone: "text-marker" },
  { text: "TWO-PHASE LEDGER", tone: "text-sheet" },
  { text: "AUTO STOCK DEDUCTION", tone: "text-marker" },
  { text: "E-RESIBO EMAIL & SMS", tone: "text-sheet" },
  { text: "ENCRYPTED BACKUPS", tone: "text-marker" },
];

export function EditorialTicker() {
  const repeated = [...TICKER_ITEMS, ...TICKER_ITEMS, ...TICKER_ITEMS, ...TICKER_ITEMS];

  return (
    <div
      className="w-full overflow-hidden bg-pencil border-y-2 border-pencil py-3.5 sm:py-4 select-none"
      aria-label="Core platform guarantees"
    >
      <div className="flex w-max animate-marquee items-center gap-8 sm:gap-12 pr-8 sm:pr-12">
        {repeated.map((item, idx) => (
          <div key={`${item.text}-${idx}`} className="flex items-center gap-8 sm:gap-12 shrink-0">
            <span
              className={`font-sans text-xs sm:text-sm font-extrabold tracking-[0.08em] uppercase whitespace-nowrap ${item.tone}`}
            >
              {item.text}
            </span>
            <span className="h-1.5 w-1.5 rounded-none bg-sheet/40 rotate-45" aria-hidden="true" />
          </div>
        ))}
      </div>
    </div>
  );
}
