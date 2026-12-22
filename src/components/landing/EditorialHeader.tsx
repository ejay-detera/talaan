"use client";

import Image from "next/image";
import Link from "next/link";

const NAV_LINKS = [
  { label: "How It Works", href: "#how-it-works" },
  { label: "Verification", href: "#verification" },
  { label: "Notepad", href: "#notepad" },
];

export function EditorialHeader() {
  function scrollToId(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    const lenis = (
      window as unknown as {
        __lenis?: { scrollTo: (target: HTMLElement | number, opts?: Record<string, unknown>) => void };
      }
    ).__lenis;
    if (lenis) lenis.scrollTo(el, { offset: -64, duration: 0.8 });
    else el.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <header className="sticky top-0 z-40 w-full bg-paper border-b-2 border-pencil">
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
        <Link
          href="#hero"
          onClick={(e) => {
            e.preventDefault();
            const lenis = (
              window as unknown as {
                __lenis?: { scrollTo: (target: number, opts?: Record<string, unknown>) => void };
              }
            ).__lenis;
            if (lenis) lenis.scrollTo(0, { duration: 0.8 });
            else window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className="inline-flex items-center gap-2.5 shrink-0 select-none"
        >
          <Image
            src="/assets/talaan-icon.png"
            alt="Talaan logo"
            width={30}
            height={30}
            className="w-7 h-7 sm:w-8 sm:h-8 object-contain"
            priority
          />
          <span className="font-display font-black text-lg sm:text-xl tracking-tight text-pencil">
            Talaan
          </span>
        </Link>

        <nav aria-label="Landing sections" className="hidden md:flex items-center gap-8">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => {
                e.preventDefault();
                scrollToId(item.href.slice(1));
              }}
              className="text-sm font-bold text-pencil hover:text-ink transition-colors whitespace-nowrap"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <Link
          href="/login?mode=signin"
          className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-row bg-ink hover:bg-ink/90 text-sheet text-sm font-bold border-2 border-ink transition-colors paper-press whitespace-nowrap shrink-0"
        >
          Sign In
        </Link>
      </div>
    </header>
  );
}
