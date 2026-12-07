"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { BookOpen, FileText, HardDriveDownload, LayoutGrid, Shield } from "lucide-react";
import { SignOutButton } from "@/components/shared/SignOutButton";

const ADMIN_TABS = [
  { label: "Overview", href: "/admin", icon: LayoutGrid },
  { label: "Audit Logs", href: "/admin/audit-logs", icon: FileText },
  { label: "Backups", href: "/admin/backups", icon: HardDriveDownload },
  { label: "User Ledgers", href: "/admin/stores", icon: BookOpen },
] as const;

export function AdminNav({ adminEmail }: { adminEmail: string }) {
  const pathname = usePathname();

  return (
    <div className="sticky top-2.5 sm:top-4 z-40 flex justify-center items-center px-3 sm:px-4 print:hidden mb-4">
      <header className="w-full max-w-5xl flex flex-wrap items-center justify-between gap-2 p-2 pl-3 rounded-sheet bg-sheet border border-rule shadow-paper-lg">
        <div className="flex items-center gap-2.5 select-none">
          <Image
            src="/assets/talaan-icon.png"
            alt="Talaan logo"
            width={28}
            height={28}
            className="flex-shrink-0 object-contain"
          />
          <span className="font-display font-bold text-base tracking-tight text-pencil">
            Talaan Admin
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-row border border-rule bg-paper text-xs font-semibold text-muted">
            <Shield className="w-3.5 h-3.5 text-ink" aria-hidden="true" />
            Read-Only
          </span>
        </div>

        <nav aria-label="Admin sections" className="flex flex-wrap items-center gap-1">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const active =
              tab.href === "/admin"
                ? pathname === "/admin"
                : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 min-h-[48px] px-3 rounded-row text-sm font-semibold transition-colors ${
                  active
                    ? "bg-ink text-sheet"
                    : "text-pencil hover:bg-paper"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 pr-1">
          <span className="hidden lg:inline text-xs font-medium text-muted truncate max-w-[180px]">
            {adminEmail}
          </span>
          <SignOutButton />
        </div>
      </header>
    </div>
  );
}
