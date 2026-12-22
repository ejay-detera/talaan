"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function EditorialClosingCta() {
  return (
    <>
      <section className="w-full ink-grid-bg border-b-2 border-pencil py-20 sm:py-28 px-4 sm:px-8">
        <div
          data-reveal
          className="max-w-4xl mx-auto text-center space-y-6 sm:space-y-8"
        >
          <h2 className="font-display font-black text-4xl sm:text-6xl lg:text-7xl leading-[0.98] tracking-[-0.03em] text-sheet text-balance">
            Every peso verified. Every customer kept.
          </h2>
          <p className="text-base sm:text-lg text-sheet/90 max-w-xl mx-auto leading-relaxed font-sans">
            Keep your paper notebook habit at the counter. Let deterministic code verify every row before it saves to your store ledger.
          </p>
          <div className="pt-2">
            <Link
              href="/login?mode=signin"
              className="inline-flex items-center justify-center gap-2.5 min-h-[56px] px-8 rounded-row bg-marker hover:brightness-95 text-pencil text-base font-extrabold border-2 border-pencil shadow-[0_6px_0_rgba(35,38,43,0.35)] paper-press transition-[filter,transform]"
            >
              <span>Open Talaan Now</span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="w-full bg-pencil text-sheet py-8 px-4 sm:px-8">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm font-sans">
          <div className="flex items-center gap-3">
            <Image
              src="/assets/talaan-icon.png"
              alt="Talaan logo"
              width={24}
              height={24}
              className="w-6 h-6 object-contain"
            />
            <span className="font-display font-extrabold text-sheet">Talaan</span>
            <span className="text-sheet/65">
              &copy; 2026 &bull; Two-Phase Bookkeeping for Philippine Sari-Sari Stores
            </span>
          </div>

          <div className="flex items-center gap-6 text-sheet/80 font-semibold">
            <a href="#how-it-works" className="hover:text-marker transition-colors">
              How It Works
            </a>
            <a href="#verification" className="hover:text-marker transition-colors">
              Verification
            </a>
            <a href="#notepad" className="hover:text-marker transition-colors">
              Notepad
            </a>
            <Link href="/login?mode=signin" className="text-marker hover:underline">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
    </>
  );
}
