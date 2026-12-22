"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Copy, Check, Send, Mail, AlertTriangle, CheckCircle2 } from "lucide-react";

type Tone = "friendly" | "firm";
type Channel = "sms" | "email";

const SMS_DRAFTS: Record<Tone, string> = {
  friendly:
    "Hi Ate Marites! Friendly reminder lang po sa verified Talaan balance niyo na ₱340.00. Pwedeng dumaan sa tindahan anytime. Salamat po!",
  firm:
    "Magandang araw po, Ate Marites. Paalala lang po na due na ang balance niyong ₱340.00 sa Aling Nena's Store. Pakisettled po kapag may time. Salamat.",
};

export function EditorialNotepadShowcase() {
  const [tone, setTone] = useState<Tone>("friendly");
  const [channel, setChannel] = useState<Channel>("sms");
  const [copied, setCopied] = useState(false);

  const activeDraft =
    channel === "sms"
      ? SMS_DRAFTS[tone]
      : "Talaan E-Resibo | Aling Nena's Store\nCustomer: Ate Marites\n• 3x Lucky Me Pancit Canton — ₱36.00\n• 2x Sardinas — ₱48.00\n• 1x Cooking Oil — ₱256.00\nVerified Total Owed: ₱340.00";

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(activeDraft);
    } catch {
      // Clipboard unavailable in restricted browser contexts
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section
      id="notepad"
      className="w-full grid grid-cols-1 lg:grid-cols-2 border-b-2 border-pencil scroll-mt-[72px]"
    >
      {/* Left 50%: Full-Bleed Highlighter Yellow Band + Pinned Counter Notepad */}
      <div className="bg-marker border-b-2 lg:border-b-0 lg:border-r-2 border-pencil px-6 sm:px-10 lg:px-14 py-14 sm:py-20 flex flex-col justify-center">
        <div className="max-w-lg mx-auto w-full space-y-8">
          <div data-reveal className="space-y-2.5">
            <p className="text-xs font-extrabold tracking-[0.08em] uppercase text-pencil/80">
              Gentle Taglish Reminders
            </p>
            <h2 className="font-display font-black text-3xl sm:text-4xl lg:text-5xl leading-[1.06] tracking-[-0.03em] text-pencil text-balance">
              Collect utang without the awkwardness.
            </h2>
          </div>

          {/* Interactive Pinned Yellow Counter Notepad */}
          <div
            data-reveal
            className="relative bg-[#FFF9D2] border-2 border-pencil p-5 sm:p-6 -rotate-1 shadow-[0_18px_32px_-12px_rgba(35,38,43,0.34)]"
          >
            {/* 3D Red Pushpin */}
            <div
              data-pin-pop
              className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-5 h-5 rounded-pill bg-margin border-2 border-pencil shadow-[0_3px_5px_rgba(35,38,43,0.35)]"
              aria-hidden="true"
            />

            {/* Controls Bar: Tone & Channel */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-pencil/20">
              <div className="inline-flex border-2 border-pencil bg-sheet rounded-row p-0.5">
                {(["friendly", "firm"] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setTone(item)}
                    className={`relative min-h-[38px] px-3 text-xs font-extrabold capitalize transition-colors cursor-pointer ${
                      tone === item ? "text-sheet" : "text-pencil hover:bg-paper"
                    }`}
                  >
                    {tone === item && (
                      <motion.span
                        layoutId="landing-tone-pill"
                        className="absolute inset-0 bg-pencil"
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      />
                    )}
                    <span className="relative z-10">{item}</span>
                  </button>
                ))}
              </div>

              <div className="inline-flex border-2 border-pencil bg-sheet rounded-row p-0.5">
                {(["sms", "email"] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setChannel(item)}
                    className={`relative min-h-[38px] px-3 text-xs font-extrabold uppercase transition-colors cursor-pointer ${
                      channel === item ? "text-sheet" : "text-pencil hover:bg-paper"
                    }`}
                  >
                    {channel === item && (
                      <motion.span
                        layoutId="landing-channel-pill"
                        className="absolute inset-0 bg-ink"
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      />
                    )}
                    <span className="relative z-10">{item === "sms" ? "SMS" : "Email"}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Message / Receipt Preview */}
            <div className="py-5 min-h-[150px] flex items-center">
              {channel === "sms" ? (
                <p className="font-hand text-2xl sm:text-3xl leading-[1.3] text-pencil">
                  &ldquo;{SMS_DRAFTS[tone]}&rdquo;
                </p>
              ) : (
                <div className="w-full bg-sheet border-2 border-pencil p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-dashed border-rule">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase text-pencil">
                      <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>E-Resibo Receipt</span>
                    </span>
                    <span className="text-xs font-bold text-muted">Ate Marites</span>
                  </div>
                  <div className="space-y-1 text-xs font-semibold text-pencil tabular-nums">
                    <div className="flex justify-between gap-2">
                      <span>3x Lucky Me Pancit Canton</span>
                      <span>₱36.00</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>2x Sardinas</span>
                      <span>₱48.00</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>1x Cooking Oil</span>
                      <span>₱256.00</span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-rule flex justify-between items-baseline text-sm font-black text-pencil tabular-nums">
                    <span>Total Owed</span>
                    <span>₱340.00</span>
                  </div>
                </div>
              )}
            </div>

            {/* Action Row */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-row bg-sheet hover:bg-paper text-pencil text-xs sm:text-sm font-extrabold border-2 border-pencil paper-press transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-paid shrink-0" aria-hidden="true" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Copy Draft</span>
                  </>
                )}
              </button>
              <Link
                href="/login?mode=signin"
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-row bg-paid hover:bg-paid/90 text-sheet text-xs sm:text-sm font-extrabold border-2 border-pencil paper-press transition-colors"
              >
                <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{channel === "sms" ? "Send SMS" : "Send Email"}</span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Right 50%: Full-Bleed Emerald Stamp Green Band + Stacked Slips */}
      <div className="bg-paid px-6 sm:px-10 lg:px-14 py-14 sm:py-20 flex flex-col justify-center">
        <div className="max-w-lg mx-auto w-full space-y-6">
          <div data-reveal className="space-y-2.5">
            <p className="text-xs font-extrabold tracking-[0.08em] uppercase text-sheet/80">
              Auto Stock &amp; E-Resibo
            </p>
            <h2 className="font-display font-black text-3xl sm:text-4xl lg:text-5xl leading-[1.06] tracking-[-0.03em] text-sheet text-balance">
              Know what to restock before palengke.
            </h2>
          </div>

          <div data-reveal-stagger className="space-y-5">
            {/* E-Resibo Statement Slip */}
            <div
              data-reveal-item
              className="bg-sheet border-2 border-pencil p-5 shadow-[0_12px_22px_-10px_rgba(35,38,43,0.35)]"
            >
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-rule">
                <span className="text-xs font-extrabold tracking-[0.06em] uppercase text-pencil">
                  E-Resibo Statement
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-row border-2 border-paid text-paid text-xs font-extrabold uppercase">
                  <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Sent</span>
                </span>
              </div>
              <div className="pt-3.5 flex items-baseline justify-between gap-3">
                <span className="font-sans text-sm sm:text-base font-semibold text-pencil">
                  Aling Nena &bull; Weekly Tab
                </span>
                <span className="font-sans text-xl font-black text-pencil tabular-nums">
                  ₱84.00
                </span>
              </div>
            </div>

            {/* Pamalengke Restock Checklist Slip */}
            <div
              data-reveal-item
              className="relative bg-sheet border-2 border-pencil pl-6 pr-5 py-5 shadow-[0_12px_22px_-10px_rgba(35,38,43,0.35)]"
            >
              {/* Red Margin Line */}
              <div
                className="absolute inset-y-0 left-3 w-[2px] bg-margin pointer-events-none"
                aria-hidden="true"
              />
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-rule">
                <span className="text-xs font-extrabold tracking-[0.06em] uppercase text-pencil">
                  Pamalengke Restock Checklist
                </span>
                <span className="text-xs font-bold uppercase text-muted">
                  Today
                </span>
              </div>

              <div className="py-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                  <span className="font-sans text-sm font-semibold text-pencil">
                    Lucky Me Pancit Canton
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-extrabold text-margin tabular-nums shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>-2 pcs</span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 px-2.5 py-2 bg-marker border border-pencil">
                  <span className="font-sans text-sm font-extrabold text-pencil">
                    Sardinas (555 / Ligo)
                  </span>
                  <span className="text-xs font-extrabold text-pencil tabular-nums shrink-0">
                    3 pcs left
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                  <span className="font-sans text-sm font-semibold text-pencil">
                    Coke Mismo 295ml
                  </span>
                  <span className="text-xs font-bold text-muted tabular-nums shrink-0">
                    18 pcs
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t-2 border-pencil flex items-baseline justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-[0.06em] text-pencil">
                  Total Restock Budget
                </span>
                <span className="font-sans text-xl font-black text-pencil tabular-nums">
                  ₱2,160.00
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
