"use client";

import { useRef, useState } from "react";
import { Mail } from "lucide-react";
import { CustomerPhoneModal } from "./CustomerPhoneModal";

export function EmailReminder({ customerId, customerName, email: initialEmail }: {
  customerId: string; customerName: string; email?: string | null;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<{ message: string; token: string } | null>(null);
  const [status, setStatus] = useState("");
  const [quota, setQuota] = useState<{ remaining?: number; retry_at?: string | null }>({});
  const [busy, setBusy] = useState(false);
  const key = useRef<string | undefined>(undefined);

  async function dispatch() {
    setBusy(true);
    setStatus("");
    try {
      key.current ??= crypto.randomUUID();
      const response = await fetch("/api/reminders/send-email", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preview ? { customer_id: customerId, request_id: key.current, preview_token: preview.token }
          : { customer_id: customerId, preview: true }),
      });
      const result = await response.json();
      setQuota(result);
      if (!response.ok) {
        setStatus(result.error?.message || "Email reminder is unavailable.");
        if (result.error?.code === "PREVIEW_CHANGED" || result.error?.code === "FAILED") {
          key.current = undefined;
          setPreview(null);
        }
      } else if (preview) {
        key.current = undefined;
        setPreview(null);
        setStatus("Email submitted.");
      } else setPreview({ message: result.message, token: result.preview_token });
    } catch {
      setStatus("Unable to reach Talaan. Check the send status before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label="Email reminder" className="space-y-3 border-t border-rule pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2 break-all"><Mail className="size-4 shrink-0" />{email || "No email saved"}</span>
      <button type="button" className="min-h-12 px-3 font-bold text-ink underline" onClick={() => setEditing(true)}>{email ? "Edit email" : "Add email"}</button>
    </div>
    {preview && <div className="whitespace-pre-wrap break-words rounded-row border border-rule bg-sheet p-3 text-pencil">{preview.message}</div>}
    {quota.remaining !== undefined && <p className="text-sm">{quota.remaining} of 3 sends remaining for this balance.{quota.retry_at && ` Next send at ${new Date(quota.retry_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })} PHT.`}</p>}
    {status && <p role="status" className="text-sm font-semibold">{status}</p>}
    <button type="button" disabled={busy || !email || Boolean(preview && quota.remaining === 0 && !status)}
      className="min-h-12 rounded-row border border-ink px-4 font-bold text-ink disabled:opacity-50" onClick={dispatch}>
      {busy ? "Working…" : preview ? "Send Email" : "Preview email"}
    </button>
    <CustomerPhoneModal field="email" title="Customer email" description="Save an email address for balance reminders. Clear it to remove the address."
      isOpen={editing} onClose={() => setEditing(false)} customerId={customerId} customerName={customerName} initialPhone={email}
      onSuccess={(updated) => { setEmail(updated); setPreview(null); key.current = undefined; }} />
  </section>;
}
