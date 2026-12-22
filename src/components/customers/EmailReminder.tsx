"use client";

import { useRef, useState, type FormEvent } from "react";
import { Mail, Send, Eye, Loader2, Check, ReceiptText, AlertCircle } from "lucide-react";
import { ConfirmActionModal } from "@/components/shared/ConfirmActionModal";
import { toast } from "@/lib/toast";
import type { ReceiptEmailItem } from "@/lib/ledger/reminder";

interface ReceiptPreview {
  storeName: string;
  customerName: string;
  issuedDate: string;
  totalFormatted: string;
  items: ReceiptEmailItem[];
}

export function EmailReminder({
  customerId,
  customerName,
  email: initialEmail,
}: {
  customerId: string;
  customerName: string;
  email?: string | null;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [editing, setEditing] = useState(false);
  const [emailDraft, setEmailDraft] = useState(initialEmail ?? "");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [savingEmail, setSavingEmail] = useState(false);
  const [preview, setPreview] = useState<{
    message: string;
    receipt?: ReceiptPreview;
    token: string;
  } | null>(null);
  const [status, setStatus] = useState("");
  const [quota, setQuota] = useState<{ remaining?: number; retry_at?: string | null }>({});
  const [busy, setBusy] = useState(false);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const key = useRef<string | undefined>(undefined);

  function startEditing() {
    setEmailDraft(email ?? "");
    setEmailError(null);
    setPendingEmail(null);
    setEditing(true);
  }

  function cancelEditing() {
    setEmailError(null);
    setPendingEmail(null);
    setEditing(false);
  }

  function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    setEmailError(null);
    const cleaned = emailDraft.trim();
    if (cleaned && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      const msg = "Enter a valid email address or leave blank to remove it.";
      setEmailError(msg);
      toast.error(msg);
      return;
    }
    setPendingEmail(cleaned);
  }

  async function executeEmailSave(cleaned: string) {
    setSavingEmail(true);
    setEmailError(null);
    try {
      const res = await fetch(`/api/customers/${customerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleaned || null }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error?.message || "Failed to update customer email.";
        setEmailError(msg);
        setPendingEmail(null);
        toast.error(msg);
        return;
      }
      const saved = data?.customer?.email_optional ?? "";
      setEmail(saved || null);
      setPreview(null);
      key.current = undefined;
      setPendingEmail(null);
      setEditing(false);
      toast.success(
        saved
          ? `Saved email for ${customerName}.`
          : `Removed email for ${customerName}.`
      );
    } catch {
      const msg = "Network error updating email. Please retry.";
      setEmailError(msg);
      setPendingEmail(null);
      toast.error(msg);
    } finally {
      setSavingEmail(false);
    }
  }

  async function dispatch() {
    setBusy(true);
    setStatus("");
    try {
      key.current ??= crypto.randomUUID();
      const response = await fetch("/api/reminders/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          preview
            ? { customer_id: customerId, request_id: key.current, preview_token: preview.token }
            : { customer_id: customerId, preview: true }
        ),
      });
      const result = await response.json();
      setQuota(result);
      if (!response.ok) {
        const msg = result.error?.message || "Email reminder is unavailable.";
        setStatus(msg);
        toast.error(msg);
        if (result.error?.code === "PREVIEW_CHANGED" || result.error?.code === "FAILED") {
          key.current = undefined;
          setPreview(null);
        }
      } else if (preview) {
        key.current = undefined;
        setPreview(null);
        setStatus("Receipt email submitted.");
        toast.success(`Email receipt sent to ${customerName}.`);
      } else {
        setPreview({
          message: result.message,
          receipt: result.receipt,
          token: result.preview_token,
        });
        toast.info("Receipt preview ready. Click Send Email to send.");
      }
    } catch {
      const msg = "Unable to reach Talaan. Check the send status before retrying.";
      setStatus(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Email reminder" className="space-y-3">
      {editing ? (
        <form
          onSubmit={handleEmailSubmit}
          className="rounded-row bg-sheet/95 border border-[#EADB85] p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`email-input-${customerId}`}
              className="text-xs font-bold text-[#383318]"
            >
              Customer email for {customerName}
            </label>
            <span className="text-[11px] text-[#6E5D1E]">
              Leave blank to remove
            </span>
          </div>

          <div className="relative">
            <Mail
              className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                emailError ? "text-margin" : "text-[#6E5D1E]"
              }`}
              aria-hidden="true"
            />
            <input
              id={`email-input-${customerId}`}
              type="email"
              value={emailDraft}
              onChange={(e) => {
                setEmailDraft(e.target.value);
                setEmailError(null);
                setPendingEmail(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape" && !savingEmail) cancelEditing();
              }}
              placeholder="customer@example.com"
              disabled={savingEmail}
              autoFocus
              aria-invalid={Boolean(emailError)}
              className={`w-full min-h-[44px] pl-9 pr-3 rounded-row border bg-sheet text-sm text-pencil placeholder:text-muted focus:outline-none select-text ${
                emailError
                  ? "border-2 border-margin bg-[#FFF2F2]"
                  : "border-[#EADB85] focus:border-ink"
              }`}
            />
          </div>

          {emailError && (
            <p role="alert" className="flex items-start gap-1.5 text-xs font-semibold text-margin">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{emailError}</span>
            </p>
          )}

          {pendingEmail !== null ? (
            <div className="rounded-row border border-[#EADB85] bg-[#FFFDF2] p-2.5 space-y-2">
              <p className="text-xs font-semibold text-[#383318] break-all">
                {pendingEmail
                  ? `Save "${pendingEmail}" for ${customerName}?`
                  : `Remove the saved email for ${customerName}?`}
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingEmail}
                  onClick={() => setPendingEmail(null)}
                  className="min-h-[40px] px-3 rounded-row border border-rule bg-sheet hover:bg-paper text-xs font-bold text-pencil cursor-pointer disabled:opacity-50"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={savingEmail}
                  onClick={() => void executeEmailSave(pendingEmail)}
                  className={`min-h-[40px] px-3.5 rounded-row text-sheet text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    pendingEmail ? "bg-ink hover:bg-ink/90" : "bg-margin hover:bg-margin/90"
                  }`}
                >
                  {savingEmail ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{pendingEmail ? "Yes, Save" : "Yes, Remove"}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingEmail}
                onClick={cancelEditing}
                className="min-h-[40px] px-3 rounded-row border border-rule bg-sheet hover:bg-paper text-xs font-bold text-pencil cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEmail}
                className="min-h-[40px] px-4 rounded-row bg-ink hover:bg-ink/90 text-sheet text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save Email</span>
              </button>
            </div>
          )}
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-row bg-sheet/85 border border-[#EADB85] px-3 py-2">
          <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-[#383318] break-all">
            <Mail className="w-3.5 h-3.5 shrink-0 text-[#6E5D1E]" aria-hidden="true" />
            <span>{email || "No email saved yet"}</span>
          </span>
          <button
            type="button"
            className="min-h-[36px] px-2.5 text-xs font-bold text-ink hover:underline cursor-pointer"
            onClick={startEditing}
          >
            {email ? "Edit email" : "Add email"}
          </button>
        </div>
      )}

      {preview?.receipt ? (
        <div className="rounded-row border border-[#D5DEC6] border-t-4 border-t-ink bg-sheet p-4 space-y-2.5 text-xs shadow-xs">
          <div className="text-center border-b border-dashed border-rule pb-2">
            <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-ink">
              <ReceiptText className="w-3 h-3" aria-hidden="true" />
              <span>E-Resibo Balance Statement</span>
            </div>
            <p className="font-display font-bold text-sm text-pencil mt-0.5">
              {preview.receipt.storeName}
            </p>
            <p className="text-[11px] text-muted">
              {preview.receipt.issuedDate} &bull; {preview.receipt.customerName}
            </p>
          </div>

          <div className="space-y-1.5">
            {preview.receipt.items.slice(0, 4).map((row, idx) => (
              <div key={`${row.date}-${idx}`} className="flex items-baseline justify-between gap-2 border-b border-dashed border-rule/70 pb-1">
                <div className="min-w-0">
                  <p className="font-semibold text-pencil truncate">{row.item}</p>
                  <p className="text-[10px] text-muted tabular-nums">
                    {row.date} &bull; {row.originalFormatted} − {row.paidFormatted}
                  </p>
                </div>
                <span className="font-bold text-pencil tabular-nums shrink-0">
                  {row.owedFormatted}
                </span>
              </div>
            ))}
            {preview.receipt.items.length > 4 && (
              <p className="text-[11px] text-muted text-center">
                +{preview.receipt.items.length - 4} more items included in full receipt email
              </p>
            )}
          </div>

          <div className="flex items-baseline justify-between pt-1.5 border-t border-dashed border-rule">
            <span className="font-bold text-muted uppercase text-[11px]">Total Owed</span>
            <span className="font-display font-black text-base text-margin tabular-nums">
              {preview.receipt.totalFormatted}
            </span>
          </div>
        </div>
      ) : preview ? (
        <div className="whitespace-pre-wrap break-words rounded-row border border-rule bg-sheet p-3 text-xs text-pencil">
          {preview.message}
        </div>
      ) : (
        <p className="text-xs text-[#6E5D1E] leading-relaxed">
          Preview generates a styled E-Resibo receipt email itemized by open balances before sending.
        </p>
      )}

      {quota.remaining !== undefined && (
        <p className="text-xs text-[#6E5D1E] font-medium">
          {quota.remaining} of 3 sends remaining for this balance.
          {quota.retry_at &&
            ` Next send at ${new Date(quota.retry_at).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
              timeZone: "Asia/Manila",
            })} PHT.`}
        </p>
      )}

      {status && (
        <p role="status" className="text-xs font-semibold text-paid flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{status}</span>
        </p>
      )}

      <div className="pt-2 border-t border-[#EADB85]/60 flex items-center justify-between gap-2">
        <span className="text-xs text-[#6E5D1E] italic">Receipt email via Brevo SMTP.</span>
        <button
          type="button"
          disabled={busy || editing || !email || Boolean(preview && quota.remaining === 0 && !status)}
          onClick={() => {
            if (preview) {
              setConfirmSendOpen(true);
            } else {
              void dispatch();
            }
          }}
          className="min-h-[42px] px-4 rounded-row bg-ink hover:bg-ink/90 text-sheet text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs"
        >
          {busy ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Working...</span>
            </>
          ) : preview ? (
            <>
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Send Email</span>
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Preview Receipt Email</span>
            </>
          )}
        </button>
      </div>

      <ConfirmActionModal
        isOpen={confirmSendOpen}
        title="Send Receipt Email?"
        message={`Are you sure you want to send this E-Resibo receipt email (${preview?.receipt?.totalFormatted ?? "balance statement"}) to ${email}?`}
        confirmLabel="Yes, Send Email"
        busy={busy}
        onCancel={() => setConfirmSendOpen(false)}
        onConfirm={() => {
          setConfirmSendOpen(false);
          void dispatch();
        }}
      />
    </section>
  );
}
