# ADR-0008 — Shared SMS and email reminders

**Status** Accepted for the owner bookkeeping implementation.

Send app email through Brevo SMTP with required STARTTLS. Use the stored customer address as the recipient and require the owner to review the current FIFO statement. Bind the preview to both the recipient and the statement.

Both channels reserve a send in Postgres before calling their provider. Share three sends per open-balance cycle and enforce a 10-minute interval. Count an ambiguous submission toward the allowance. SMTP acceptance records a submitted message. Inbox delivery must be verified independently.

Encrypt message text and expire it after 30 days. Save dispatch history without bodies in new backup archives. Keep draft history separate from dispatches so a send cannot replace the last draft.
