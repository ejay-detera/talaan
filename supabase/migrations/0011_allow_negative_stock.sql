-- Migration 0011: Allow negative stock_qty on store_items
-- Confirmed utang/cash_sale entries deduct from stock_qty and may push stock below zero (red warning state).

do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.store_items'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%stock_qty%'
  loop
    execute format('alter table public.store_items drop constraint if exists %I', c_name);
  end loop;
end $$;
