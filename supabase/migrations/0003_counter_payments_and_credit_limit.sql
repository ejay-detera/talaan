-- Migration 0003: Counter Payments and Customer Credit Limit
-- Renamed from duplicate unapplied 0002_counter_payments_and_credit_limit.sql (verified unapplied 2026-12-03)
-- Supports TAL-10: Direct Counter Payments and Credit Limit Nudge

-- 1. Allow manual counter payments without a photographed page (preserves confirmed page immutability, OWASP A04/A08)
alter table public.entries alter column page_id drop not null;

-- 2. Add customizable credit limit to customers (default ₱500.00)
alter table public.customers
  add column if not exists credit_limit numeric(10,2)
  default 500.00
  check (credit_limit is null or credit_limit >= 0);
