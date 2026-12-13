"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, RotateCw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled route error:", error);
  }, [error]);

  return (
    <main className="flex-1 flex items-center justify-center px-4 py-12 text-pencil font-sans">
      <section
        role="alert"
        aria-labelledby="error-heading"
        className="w-full max-w-md bg-sheet border border-rule rounded-sheet shadow-paper p-6 sm:p-8 space-y-5"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-row border border-margin/30 bg-[#FDF2F2] text-margin">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1
              id="error-heading"
              className="font-display text-xl sm:text-2xl font-bold text-pencil tracking-tight"
            >
              Unable to load this page
            </h1>
            <p className="text-sm text-muted leading-relaxed">
              The store ledger could not be loaded right now. Try reloading, or sign in again if your session changed.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <Button type="button" onClick={() => reset()} className="flex-1">
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            Try Again
          </Button>
          <Link
            href="/login"
            className={buttonVariants({ variant: "secondary", className: "flex-1" })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Login
          </Link>
        </div>
      </section>
    </main>
  );
}
