"use client";

import { useEffect, useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export function LandingMotionOrchestrator({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      return;
    }

    const ctx = gsap.context(() => {
      // 1. Hero Load Choreography (immediate crisp entrance)
      const heroTl = gsap.timeline({ defaults: { ease: "power3.out" } });

      heroTl
        .from("[data-hero-line]", {
          y: 44,
          opacity: 0,
          duration: 0.72,
          stagger: 0.08,
          clearProps: "transform,opacity",
        })
        .from(
          "[data-hero-swipe]",
          {
            scaleX: 0,
            transformOrigin: "left center",
            duration: 0.45,
            ease: "power2.out",
          },
          "-=0.35"
        )
        .from(
          "[data-hero-copy]",
          {
            y: 20,
            opacity: 0,
            duration: 0.55,
            stagger: 0.08,
            clearProps: "transform,opacity",
          },
          "-=0.32"
        )
        .from(
          "[data-hero-artifact]",
          {
            y: -28,
            opacity: 0,
            duration: 0.7,
            stagger: 0.14,
            ease: "back.out(1.25)",
            clearProps: "transform,opacity",
          },
          "-=0.65"
        )
        .from(
          "[data-hero-stamp]",
          {
            scale: 1.55,
            opacity: 0,
            duration: 0.34,
            ease: "power4.in",
            clearProps: "transform,opacity",
          },
          "-=0.18"
        );

      // 2. ScrollTrigger Parallax Depth on Hero Collage Artifacts
      gsap.utils.toArray<HTMLElement>("[data-parallax-depth]").forEach((el) => {
        const depth = Number(el.dataset.parallaxDepth || "20");
        gsap.to(el, {
          y: -depth,
          ease: "none",
          scrollTrigger: {
            trigger: "#hero",
            start: "top top",
            end: "bottom top",
            scrub: 0.7,
          },
        });
      });

      // 3. Scroll-Triggered Reveals Across Bands
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
        gsap.from(el, {
          y: 34,
          opacity: 0,
          duration: 0.68,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: el,
            start: "top 86%",
            once: true,
          },
        });
      });

      // 4. Staggered Slip / Checklist Row Reveals
      gsap.utils.toArray<HTMLElement>("[data-reveal-stagger]").forEach((group) => {
        const items = group.querySelectorAll("[data-reveal-item]");
        if (!items.length) return;
        gsap.from(items, {
          y: 22,
          opacity: 0,
          duration: 0.5,
          stagger: 0.08,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: group,
            start: "top 84%",
            once: true,
          },
        });
      });

      // 5. Pushpin Pop on Counter Notepad Band
      gsap.utils.toArray<HTMLElement>("[data-pin-pop]").forEach((pin) => {
        gsap.from(pin, {
          scale: 0,
          y: -14,
          duration: 0.42,
          ease: "back.out(2.2)",
          clearProps: "transform",
          scrollTrigger: {
            trigger: pin,
            start: "top 85%",
            once: true,
          },
        });
      });
    }, root);

    // Sync Lenis scrolling to GSAP ScrollTrigger updates
    const syncTimer = window.setInterval(() => {
      const lenis = (
        window as unknown as {
          __lenis?: { on?: (ev: string, cb: () => void) => void; off?: (ev: string, cb: () => void) => void };
        }
      ).__lenis;
      if (lenis?.on) {
        lenis.on("scroll", ScrollTrigger.update);
        ScrollTrigger.refresh();
        window.clearInterval(syncTimer);
      }
    }, 100);

    return () => {
      window.clearInterval(syncTimer);
      ctx.revert();
    };
  }, []);

  return (
    <div ref={rootRef} className="min-h-screen flex flex-col bg-paper text-pencil overflow-x-clip">
      {children}
    </div>
  );
}
