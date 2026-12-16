"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Loader2 } from "lucide-react";
import { clearOfflineScans } from "@/lib/offline-db";
import { toast } from "@/lib/toast";

interface SignOutButtonProps {
  className?: string;
}

/**
 * Signs out of Supabase Auth and wipes all client-side PII caches
 * (`sessionStorage` chat/review drafts and `IndexedDB` offline notebook photos)
 * to protect shared store devices (OWASP A02 / A07).
 */
export async function clearClientSessionCaches(): Promise<void> {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.removeItem("talaan_ask_messages");
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const key = window.sessionStorage.key(i);
        if (key && key.startsWith("talaan_")) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        window.sessionStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage errors in restricted browser modes
  }

  try {
    await clearOfflineScans();
  } catch {
    // Ignore IndexedDB cleanup errors
  }
}

export function SignOutButton({ className = "" }: SignOutButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      await clearClientSessionCaches();
      toast.info("Signed out cleanly.");
      router.push("/");
      router.refresh();
    } catch {
      toast.error("Unable to sign out.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={loading}
      className={`inline-flex items-center gap-1.5 text-xs text-muted hover:text-margin transition-colors cursor-pointer py-1.5 px-2 rounded-full hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${className}`}
      aria-label="Sign out"
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <LogOut className="w-3.5 h-3.5" />
      )}
      <span className="hidden sm:inline">{loading ? "Signing out..." : "Sign out"}</span>
    </button>
  );
}
