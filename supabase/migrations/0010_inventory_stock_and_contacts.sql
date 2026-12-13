-- Migration 0010: Inventory Stock Quantity & Extracted Customer Contacts
-- Supports Inventory Management (store_items.stock_qty) and Listahan Contact Extraction

alter table public.store_items
  add column if not exists stock_qty numeric(10,2) not null default 0
  check (stock_qty >= 0);

grant delete on public.store_items to authenticated;

alter table public.entries
  add column if not exists extracted_customer_phone text,
  add column if not exists extracted_customer_email text;
