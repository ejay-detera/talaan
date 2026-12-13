"use client";

import { useEffect } from "react";

interface LenisLike {
  stop?: () => void;
  start?: () => void;
}

/**
 * Locks background page scroll and pauses Lenis momentum scrolling while a modal is open.
 */
export function useLockBodyScroll(locked: boolean): void {
  useEffect(() => {
    if (!locked || typeof document === "undefined") return;

    const prevOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const lenis = (window as unknown as { __lenis?: LenisLike | null }).__lenis;
    lenis?.stop?.();

    return () => {
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      lenis?.start?.();
    };
  }, [locked]);
}
