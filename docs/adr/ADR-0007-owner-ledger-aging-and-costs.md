# ADR-0007 — FIFO aging, unapplied credit, and wholesale cost recognition

**Status** Accepted for the owner bookkeeping implementation.

Derive accounts receivable from confirmed entries ordered by notebook date or store-local recorded date, then recorded time and ID. Allocate oldest first. Require the owner to review an excess payment before confirmation. Record the excess on the original receipt and link later applications as separate rows. This retains the receipt and the application date.

Capture catalog unit cost at confirmation. Record receipt-backed historical costs separately from immutable ledger entries. Measure realized gross profit from proceeds and cumulative proportional cost release. Report incomplete coverage when sale quantity or wholesale cost is absent. The current catalog price applies to the restock budget.
