"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { CheckCircle2, AlertTriangle, RotateCcw } from "lucide-react";

const STEPS = [
  {
    num: "01",
    title: "Capture Photo",
    desc: "Snap any notebook page or loose counter slip. Talaan reads Taglish handwriting into structured draft rows.",
  },
  {
    num: "02",
    title: "Verify Centavos",
    desc: "Deterministic code—never an LLM—recomputes quantity × unit price and highlights mismatches in yellow.",
  },
  {
    num: "03",
    title: "Confirm Ledger",
    desc: "One tap commits the two-ply entry, deducts sari-sari inventory stock, and updates customer utang balances.",
  },
  {
    num: "04",
    title: "Send Notepad Reminder",
    desc: "Draft a polite Taglish SMS or E-Resibo receipt straight from the counter notepad with zero auto-sending.",
  },
];

const SOY_SAUCE = 2650;
const TUNA_TOTAL = 7400;
const CANTON_COMPUTED = 3600;
const CANTON_WRITTEN = 4600;

function formatPeso(centavos: number): string {
  return `₱${(centavos / 100).toFixed(2)}`;
}

export function EditorialReceiptFlow() {
  const [activeStep, setActiveStep] = useState(0);
  const [useComputed, setUseComputed] = useState(false);

  const cantonAmount = useComputed ? CANTON_COMPUTED : CANTON_WRITTEN;
  const computedTotal = SOY_SAUCE + cantonAmount + TUNA_TOTAL;
  const writtenTotal = SOY_SAUCE + CANTON_WRITTEN + TUNA_TOTAL;

  return (
    <section
      id="how-it-works"
      className="w-full grid grid-cols-1 lg:grid-cols-2 border-b-2 border-pencil scroll-mt-[72px]"
    >
      {/* Left Column: 4-Step Editorial Chapter Index */}
      <div className="bg-sheet border-b-2 lg:border-b-0 lg:border-r-2 border-pencil flex flex-col">
        <div data-reveal className="px-6 sm:px-10 lg:px-14 pt-12 sm:pt-16 pb-8 sm:pb-10 border-b border-rule">
          <p className="text-xs font-extrabold tracking-[0.08em] uppercase text-ink mb-3">
            The 4-Step Counter Flow
          </p>
          <h2 className="font-display font-black text-3xl sm:text-4xl lg:text-5xl leading-[1.06] tracking-[-0.03em] text-pencil text-balance">
            From ballpen scribble to verified ledger.
          </h2>
        </div>

        <div className="flex-1 flex flex-col divide-y divide-rule">
          {STEPS.map((step, idx) => {
            const isActive = activeStep === idx;
            return (
              <button
                key={step.num}
                type="button"
                onClick={() => setActiveStep(idx)}
                className={`relative w-full text-left px-6 sm:px-10 lg:px-14 py-6 sm:py-7 flex items-start gap-5 transition-colors cursor-pointer min-h-[84px] ${
                  isActive
                    ? "bg-ink text-sheet"
                    : "bg-sheet text-pencil hover:bg-paper"
                }`}
              >
                <span
                  className={`font-display font-black text-2xl sm:text-3xl tabular-nums leading-none shrink-0 mt-0.5 ${
                    isActive ? "text-sheet" : "text-pencil"
                  }`}
                >
                  {step.num}
                </span>
                <span className="space-y-1.5">
                  <span className="block font-display font-extrabold text-lg sm:text-xl leading-tight">
                    {step.title}
                  </span>
                  <span
                    className={`block font-sans text-sm sm:text-base leading-relaxed ${
                      isActive ? "text-sheet/90" : "text-muted"
                    }`}
                  >
                    {step.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Column: Interactive Thermal Verification Receipt */}
      <div
        id="verification"
        className="bg-paper px-6 sm:px-10 lg:px-14 py-14 sm:py-20 flex flex-col items-center justify-center scroll-mt-[72px]"
      >
        <div
          data-reveal
          className="w-full max-w-[440px]"
          style={{ filter: "drop-shadow(0 16px 24px rgba(35,38,43,0.16))" }}
        >
          <div className="torn-bottom bg-[#FFFEF8] border-x-2 border-t-2 border-pencil px-6 sm:px-7 pt-6 pb-10">
            {/* Receipt Header */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b-2 border-dashed border-rule">
              <div>
                <p className="text-xs font-extrabold tracking-[0.06em] uppercase text-pencil">
                  Aling Nena&apos;s Store
                </p>
                <p className="text-xs font-semibold text-muted mt-0.5">
                  Interactive Verification Proof
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-row border-2 border-pencil bg-marker text-pencil text-xs font-extrabold tracking-[0.06em] uppercase tabular-nums shrink-0">
                Step {STEPS[activeStep].num} Active
              </span>
            </div>

            {/* Line Items */}
            <div className="py-5 space-y-4 border-b-2 border-dashed border-rule">
              {/* Row 1 */}
              <div className="flex items-center justify-between gap-3 px-1">
                <span className="font-sans text-sm sm:text-base font-semibold text-pencil">
                  1x Silver Swan Soy Sauce 385ml
                </span>
                <span className="font-sans text-sm sm:text-base font-bold text-pencil tabular-nums shrink-0">
                  {formatPeso(SOY_SAUCE)}
                </span>
              </div>

              {/* Row 2: Interactive Math Discrepancy */}
              <motion.div
                layout
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className={`p-3.5 border-2 transition-colors ${
                  useComputed
                    ? "bg-sheet border-paid"
                    : "bg-marker border-pencil"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="font-sans font-extrabold text-sm sm:text-base text-pencil">
                    3x Lucky Me Pancit Canton
                  </span>
                  <span className="font-sans font-extrabold text-sm sm:text-base text-pencil tabular-nums shrink-0">
                    {formatPeso(cantonAmount)}
                  </span>
                </div>

                {useComputed ? (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-paid">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Fixed to deterministic 3 &times; ₱12.00</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setUseComputed(false)}
                      className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-row border border-pencil/40 bg-paper text-pencil text-xs font-bold hover:bg-rule/50 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Reset demo</span>
                    </button>
                  </div>
                ) : (
                  <div className="mt-2.5 space-y-2.5">
                    <p className="inline-flex items-center gap-1.5 text-xs font-bold text-margin">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="tabular-nums">
                        Notebook wrote: {formatPeso(CANTON_WRITTEN)} (Expected 3 &times; ₱12.00 = {formatPeso(CANTON_COMPUTED)})
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() => setUseComputed(true)}
                      className="w-full min-h-[48px] px-4 rounded-row bg-margin hover:bg-margin/90 text-sheet text-sm font-extrabold border-2 border-pencil paper-press transition-colors cursor-pointer tabular-nums"
                    >
                      Use Computed {formatPeso(CANTON_COMPUTED)}
                    </button>
                  </div>
                )}
              </motion.div>

              {/* Row 3 */}
              <div className="flex items-center justify-between gap-3 px-1">
                <span className="font-sans text-sm sm:text-base font-semibold text-pencil">
                  2x Century Tuna Flakes 155g
                </span>
                <span className="font-sans text-sm sm:text-base font-bold text-pencil tabular-nums shrink-0">
                  {formatPeso(TUNA_TOTAL)}
                </span>
              </div>
            </div>

            {/* Two-Ply Proof Bar Totals */}
            <div className="pt-5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-muted">
                <span className="uppercase tracking-[0.06em]">Written Total</span>
                <span className="tabular-nums">{formatPeso(writtenTotal)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-[0.06em] text-pencil">
                  Computed Total
                </span>
                <span className="font-sans font-black text-3xl text-pencil tabular-nums">
                  {formatPeso(computedTotal)}
                </span>
              </div>
            </div>

            {/* Bottom Verification Stamp */}
            <div className="mt-5 pt-4 border-t border-rule flex items-center justify-between gap-3">
              {useComputed ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-row border-2 border-paid text-paid text-xs font-extrabold uppercase tracking-[0.06em] -rotate-2">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Balanced</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-margin">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Needs owner check</span>
                </span>
              )}
              <span className="text-xs font-semibold text-muted tabular-nums">
                Integer centavos
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
