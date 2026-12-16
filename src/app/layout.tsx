import type { Metadata } from "next";
import {
  Bricolage_Grotesque,
  Atkinson_Hyperlegible_Next,
  Caveat,
} from "next/font/google";
import "./globals.css";

const bricolageGrotesque = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  display: "swap",
});

const atkinsonHyperlegible = Atkinson_Hyperlegible_Next({
  variable: "--font-atkinson",
  subsets: ["latin"],
  display: "swap",
});

const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Talaan — Notebook-to-Ledger Agent",
  description:
    "Two-phase notebook extraction and centavo-accurate bookkeeping for Philippine sari-sari stores.",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/assets/talaan-icon.png", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/assets/talaan-icon.png",
  },
};

import { SystemBackground } from "@/components/shared/SystemBackground";
import { SmoothScrollProvider } from "@/components/providers/SmoothScrollProvider";
import { ToastViewport } from "@/components/shared/ToastViewport";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${bricolageGrotesque.variable} ${atkinsonHyperlegible.variable} ${caveat.variable} min-h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-paper text-pencil font-sans relative w-full max-w-full">
        <SmoothScrollProvider>
          <SystemBackground />
          <div className="relative z-10 flex-1 flex flex-col w-full max-w-full min-w-0">
            {children}
          </div>
          <ToastViewport />
        </SmoothScrollProvider>
      </body>
    </html>
  );
}
