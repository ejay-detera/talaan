"use client";

import Link from "next/link";
import { BookOpen, PlayCircle, Camera, CheckCircle2, AlertTriangle } from "lucide-react";

export function EditorialPosterHero() {
  function scrollToVerification() {
    const el = document.getElementById("verification");
    if (!el) return;
    const lenis = (
      window as unknown as {
        __lenis?: { scrollTo: (target: HTMLElement | number, opts?: Record<string, unknown>) => void };
      }
    ).__lenis;
    if (lenis) lenis.scrollTo(el, { offset: -64, duration: 0.85 });
    else el.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <section
      id="hero"
      className="w-full grid grid-cols-1 lg:grid-cols-2 border-b-2 border-pencil min-h-[calc(100dvh-72px)]"
    >
      {/* Left 50%: Ruled Paper Poster Column */}
      <div className="relative ruled-paper-bg flex flex-col justify-between px-10 sm:px-14 lg:px-16 xl:px-20 py-10 sm:py-14 lg:py-16 border-b-2 lg:border-b-0 lg:border-r-2 border-pencil">
        {/* Signature Red Margin Line */}
        <div
          className="absolute inset-y-0 left-5 sm:left-8 w-[2px] bg-margin pointer-events-none"
          aria-hidden="true"
        />

        <div className="space-y-6 sm:space-y-7 max-w-xl my-auto">
          <div
            data-hero-copy
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-row border-2 border-pencil bg-sheet text-pencil text-xs font-extrabold tracking-[0.06em] uppercase"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Manila Counter Editorial</span>
          </div>

          <h1 className="font-display font-black text-[clamp(3.15rem,6.2vw,5.4rem)] leading-[0.94] tracking-[-0.04em] text-pencil text-balance">
            <span data-hero-line className="block">
              Keep the
            </span>
            <span data-hero-line className="block">
              paper.
            </span>
            <span data-hero-line className="block">
              Let
            </span>
            <span data-hero-line className="block">
              <span className="relative inline-block px-1.5 -mx-1.5">
                <span
                  data-hero-swipe
                  className="absolute inset-x-0 bottom-[6%] top-[10%] bg-marker -z-0"
                  aria-hidden="true"
                />
                <span className="relative z-10">code count.</span>
              </span>
            </span>
          </h1>

          <p
            data-hero-copy
            className="text-base sm:text-[1.0625rem] text-pencil/85 leading-relaxed font-sans max-w-lg"
          >
            Snap your handwritten <em className="not-italic font-bold">listahan</em>. Talaan reads
            every item, catches mental-math errors in integer centavos, and posts a verified
            two-ply counter ledger.
          </p>

          <div data-hero-copy className="flex flex-wrap items-center gap-4 pt-1">
            <Link
              href="/login?mode=signin"
              className="inline-flex items-center justify-center min-h-[52px] px-7 rounded-row bg-ink hover:bg-ink/90 text-sheet text-sm sm:text-base font-extrabold border-2 border-ink paper-press transition-colors"
            >
              Start Store Ledger
            </Link>
            <button
              type="button"
              onClick={scrollToVerification}
              className="inline-flex items-center gap-2 min-h-[52px] px-2 text-sm sm:text-base font-extrabold text-pencil underline decoration-2 underline-offset-4 hover:text-ink transition-colors cursor-pointer"
            >
              <PlayCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>See verification</span>
            </button>
          </div>
        </div>

        {/* Bottom Honest Proof Strip */}
        <div
          data-hero-copy
          className="mt-10 pt-5 border-t border-rule grid grid-cols-3 gap-4 max-w-xl"
        >
          <div>
            <p className="text-xs font-bold tracking-[0.06em] uppercase text-muted">
              Arithmetic Engine
            </p>
            <p className="font-sans font-extrabold text-sm sm:text-base text-pencil tabular-nums mt-0.5">
              ₱0.00 LLM Math
            </p>
          </div>
          <div>
            <p className="text-xs font-bold tracking-[0.06em] uppercase text-muted">
              Workflow
            </p>
            <p className="font-sans font-extrabold text-sm sm:text-base text-pencil mt-0.5">
              Prepare &rarr; Confirm
            </p>
          </div>
          <div>
            <p className="text-xs font-bold tracking-[0.06em] uppercase text-muted">
              Audit Trail
            </p>
            <p className="font-sans font-extrabold text-sm sm:text-base text-paid mt-0.5">
              Two-Ply Verified
            </p>
          </div>
        </div>
      </div>

      {/* Right 50%: Ballpen Blue Composition Graph Field + 3-Layer Paper Collage */}
      <div className="relative ink-grid-bg flex items-center justify-center px-5 sm:px-10 lg:px-12 py-14 sm:py-16 lg:py-12 overflow-hidden">
        <div className="relative w-full max-w-[500px] min-h-[420px] sm:min-h-[460px] flex items-center justify-center">
          {/* Layer 1: Raw Listahan Photo Slip (tilted back left) */}
          <div
            data-hero-artifact
            data-parallax-depth="26"
            className="absolute top-0 left-0 sm:left-2 w-[62%] max-w-[270px] -rotate-3 bg-[#FFFEF8] border-2 border-pencil p-4 sm:p-5 z-10 shadow-[0_14px_28px_-10px_rgba(35,38,43,0.4)]"
          >
            {/* Tape Strip */}
            <div
              className="absolute -top-3 left-1/2 -translate-x-1/2 w-16 h-5 bg-rule/85 border border-pencil/20 rotate-2"
              aria-hidden="true"
            />
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-rule">
              <span className="text-xs font-extrabold tracking-[0.06em] uppercase text-muted">
                Raw Listahan Photo
              </span>
              <Camera className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
            </div>
            <div className="font-hand text-2xl leading-[1.4] text-pencil pt-2.5 space-y-1">
              <p className="font-bold">Aling Nena</p>
              <p>3 pancit canton @ 12 = 46</p>
              <p>2 sardinas @ 24 = 48</p>
            </div>
          </div>

          {/* Layer 2: Torn-Bottom Counter Proof Receipt (center foreground) */}
          <div
            data-hero-artifact
            data-parallax-depth="10"
            className="relative z-20 ml-auto mr-0 sm:mr-2 mt-16 w-[84%] max-w-[330px] rotate-1"
            style={{ filter: "drop-shadow(0 14px 20px rgba(35,38,43,0.34))" }}
          >
            <div className="torn-bottom bg-[#FFFEF8] border-x-2 border-t-2 border-pencil px-5 pt-5 pb-9">
              <div className="text-center pb-3 border-b-2 border-dashed border-rule">
                <p className="text-xs font-extrabold tracking-[0.08em] uppercase text-pencil">
                  Talaan Counter Receipt
                </p>
                <p className="text-xs font-semibold text-muted tabular-nums mt-0.5">
                  Verified Review Slip
                </p>
              </div>

              <div className="py-3.5 space-y-3 border-b-2 border-dashed border-rule">
                {/* Flagged Row */}
                <div className="bg-marker px-2.5 py-2 border border-pencil/30">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-sans font-extrabold text-sm text-pencil">
                      Pancit Canton x3
                    </span>
                    <span className="font-sans font-extrabold text-sm text-pencil tabular-nums">
                      ₱36.00
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1 text-xs font-bold">
                    <span className="inline-flex items-center gap-1 text-margin">
                      <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="line-through tabular-nums">Written: ₱46.00</span>
                    </span>
                    <span className="text-pencil tabular-nums">Fixed -₱10.00</span>
                  </div>
                </div>

                {/* Clean Row */}
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="font-sans font-semibold text-sm text-pencil">
                    Sardinas x2 @ ₱24.00
                  </span>
                  <span className="font-sans font-bold text-sm text-pencil tabular-nums">
                    ₱48.00
                  </span>
                </div>
              </div>

              <div className="pt-3.5 flex items-baseline justify-between gap-2">
                <span className="text-xs font-extrabold tracking-[0.06em] uppercase text-pencil">
                  Verified Total
                </span>
                <span className="font-sans font-black text-2xl text-pencil tabular-nums">
                  ₱84.00
                </span>
              </div>

              {/* Pressed Stamp */}
              <div className="mt-4 flex justify-end">
                <div
                  data-hero-stamp
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-row border-2 border-paid text-paid font-display font-extrabold text-xs tracking-[0.06em] uppercase -rotate-4"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Verified &bull; ₱84.00</span>
                </div>
              </div>
            </div>
          </div>

          {/* Layer 3: Mini Pinned Yellow Counter Notepad (bottom left) */}
          <div
            data-hero-artifact
            data-parallax-depth="34"
            className="absolute bottom-0 left-0 sm:left-0 w-[62%] max-w-[248px] -rotate-2 bg-[#FFF9D2] border-2 border-pencil p-4 z-30 shadow-[0_14px_26px_-8px_rgba(35,38,43,0.42)]"
          >
            {/* Red Pushpin */}
            <div
              className="absolute -top-2 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-pill bg-margin border-2 border-pencil shadow-[0_2px_3px_rgba(35,38,43,0.35)]"
              aria-hidden="true"
            />
            <p className="text-xs font-extrabold tracking-[0.06em] uppercase text-muted border-b border-pencil/20 pb-1.5 mb-2">
              Counter Memo &bull; SMS Draft
            </p>
            <p className="font-hand text-xl leading-[1.3] text-pencil">
              &ldquo;Hi Aling Nena! Verified na po yung listahan niyo: ₱84.00 total. Salamat po!&rdquo;
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
