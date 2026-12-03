create table public.store_items (
  store_id uuid not null references public.stores(id) on delete cascade,
  normalized_name text not null check (length(normalized_name) between 1 and 120),
  name text not null check (length(name) between 1 and 120),
  unit_price numeric(10,2) not null check (unit_price >= 0),
  cost_price numeric(10,2) not null check (cost_price >= 0),
  primary key (store_id, normalized_name)
);

alter table public.entries
  add column unapplied_amount numeric(10,2)
    check (unapplied_amount is null or (entry_type = 'payment' and unapplied_amount between 0 and amount)),
  add column application_source_id uuid references public.entries(id) on delete cascade,
  add column cost_price numeric(10,2) check (cost_price is null or (entry_type <> 'payment' and cost_price >= 0));

create index entries_confirmed_customer on public.entries (customer_id, store_id) where confirmed_by_user;
create index entries_application_source on public.entries (application_source_id) where application_source_id is not null;

create table public.entry_costs (
  entry_id uuid primary key references public.entries(id) on delete cascade,
  cost_price numeric(10,2) not null check (cost_price >= 0),
  receipt_reference text not null check (length(trim(receipt_reference)) between 1 and 160)
);

alter table public.store_items enable row level security;
alter table public.store_items force row level security;
alter table public.entry_costs enable row level security;
alter table public.entry_costs force row level security;
revoke all on public.store_items, public.entry_costs from public, anon;
grant select, insert, update on public.store_items, public.entry_costs to authenticated;

create policy "Owner catalog" on public.store_items for all to authenticated
  using (store_id in (select id from public.stores where owner_id = (select auth.uid())))
  with check (store_id in (select id from public.stores where owner_id = (select auth.uid())));

create policy "Owner verified historical costs" on public.entry_costs for all to authenticated
  using (entry_id in (select id from public.entries where confirmed_by_user and entry_type in ('credit', 'cash_sale') and cost_price is null))
  with check (entry_id in (select id from public.entries where confirmed_by_user and entry_type in ('credit', 'cash_sale') and cost_price is null));

create or replace function public.prepare_confirmed_entry()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  balance numeric;
  excess numeric;
  held numeric;
  effective_day date;
begin
  if not new.confirmed_by_user or (select auth.uid()) is null then
    return new;
  end if;

  -- Serialize writes that can change the balance reviewed by an owner.
  perform id from public.stores where id = new.store_id for update;
  if not found then raise exception 'STORE_NOT_FOUND'; end if;

  new.created_at := clock_timestamp();
  new.cost_price := null;
  if new.entry_type <> 'payment' then
    if new.application_source_id is not null then raise exception 'INVALID_APPLICATION'; end if;
    select i.cost_price into new.cost_price from public.store_items i
      where i.store_id = new.store_id
        and i.normalized_name = lower(regexp_replace(trim(new.item), '\s+', ' ', 'g'));
    return new;
  end if;

  if not exists (select 1 from public.customers c where c.id = new.customer_id and c.store_id = new.store_id) then
    raise exception 'CUSTOMER_STORE_MISMATCH';
  end if;

  select p.page_date into effective_day from public.pages p
    where p.id = new.page_id and p.store_id = new.store_id;
  effective_day := coalesce(effective_day, (new.created_at at time zone 'Asia/Manila')::date);
  select greatest(0, coalesce(sum(case e.entry_type
    when 'credit' then e.amount when 'payment' then -e.amount + coalesce(e.unapplied_amount, 0)
    else 0 end), 0)) into balance
  from public.entries e left join public.pages p on p.id = e.page_id
  where e.store_id = new.store_id and e.customer_id = new.customer_id and e.confirmed_by_user
    and coalesce(p.page_date, (e.created_at at time zone 'Asia/Manila')::date) <= effective_day;

  if new.application_source_id is not null then
    select source.unapplied_amount - coalesce((select sum(a.amount) from public.entries a
      where a.application_source_id = source.id and a.confirmed_by_user), 0) into held
    from public.entries source
    where source.id = new.application_source_id and source.customer_id = new.customer_id
      and source.store_id = new.store_id and source.confirmed_by_user and source.unapplied_amount > 0;
    if new.page_id is not null or held is null or new.amount > least(held, balance) then
      raise exception 'INVALID_APPLICATION';
    end if;
    new.unapplied_amount := 0;
    return new;
  end if;

  excess := greatest(0, new.amount - balance);
  if coalesce(new.unapplied_amount, 0) <> excess then
    raise exception 'OVERPAYMENT_REVIEW:%', excess;
  end if;
  new.unapplied_amount := excess;
  return new;
end;
$$;

create trigger prepare_new_ledger_entry before insert or update of confirmed_by_user
on public.entries for each row when (new.confirmed_by_user)
execute function public.prepare_confirmed_entry();

-- Extend the existing atomic confirmation contract with owner-reviewed amounts.
create or replace function public.confirm_page(
  p_page_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public, auth, pg_temp
as $$
declare
  v_page public.pages%rowtype;
  v_entries_json jsonb;
  v_entry_count integer;
  v_entry jsonb;
  v_kept_ids uuid[] := array[]::uuid[];
  v_affected_customers uuid[] := array[]::uuid[];
  v_customer_id uuid;
  v_customer_valid boolean;
  v_new_entry_id uuid;
  v_new_cust_name text;
  v_norm_cust_name text;
  v_written_total numeric(10,2);
  v_computed_total numeric(10,2) := 0.00;
  v_has_discrepancy boolean := false;
  v_entry_index integer := -1;
  v_balances jsonb := '[]'::jsonb;
begin
  -- 1. Lock the page row for update to prevent concurrent double-confirmation
  select * into v_page
  from public.pages
  where id = p_page_id
  for update;

  if not found then
    raise exception 'PAGE_NOT_FOUND';
  end if;

  if v_page.status = 'confirmed' then
    raise exception 'ALREADY_CONFIRMED';
  end if;

  if v_page.status <> 'needs_review' then
    raise exception 'INVALID_PAGE_STATE';
  end if;

  v_entries_json := p_payload->'entries';
  if v_entries_json is null or jsonb_typeof(v_entries_json) <> 'array' then
    raise exception 'INVALID_ENTRIES_PAYLOAD';
  end if;

  v_entry_count := jsonb_array_length(v_entries_json);
  if v_entry_count < 1 or v_entry_count > 200 then
    raise exception 'INVALID_ENTRY_COUNT';
  end if;

  perform id from public.stores where id = v_page.store_id for update;

  -- 2. Process each entry in the human-reviewed payload
  for v_entry in select * from jsonb_array_elements(v_entries_json)
  loop
    v_entry_index := v_entry_index + 1;
    v_customer_id := null;

    -- Handle new customer creation if specified
    v_new_cust_name := trim(coalesce(v_entry->>'new_customer_name', ''));
    if v_new_cust_name <> '' then
      v_norm_cust_name := lower(regexp_replace(v_new_cust_name, '[.,\-_/]', ' ', 'g'));
      v_norm_cust_name := trim(regexp_replace(v_norm_cust_name, '\s+', ' ', 'g'));

      insert into public.customers (store_id, name, normalized_name)
      values (v_page.store_id, v_new_cust_name, v_norm_cust_name)
      on conflict (store_id, normalized_name) do update
        set name = excluded.name
      returning id into v_customer_id;
    elsif (v_entry->>'customer_id') is not null and (v_entry->>'customer_id') <> '' then
      v_customer_id := (v_entry->>'customer_id')::uuid;
      -- Explicit tenant ownership check on customer_id (OWASP A01)
      select exists (
        select 1 from public.customers
        where id = v_customer_id and store_id = v_page.store_id
      ) into v_customer_valid;

      if not v_customer_valid then
        raise exception 'CUSTOMER_STORE_MISMATCH';
      end if;
    end if;

    if v_customer_id is not null and not (v_customer_id = any(v_affected_customers)) then
      v_affected_customers := array_append(v_affected_customers, v_customer_id);
    end if;

    -- Update existing unconfirmed entry or insert newly added entry
    if (v_entry->>'id') is not null and (v_entry->>'id') <> '' then
      update public.entries
      set
        customer_id = v_customer_id,
        item = trim(v_entry->>'item'),
        quantity = case when (v_entry->>'quantity') is not null then (v_entry->>'quantity')::numeric(10,2) else null end,
        unit_price = case when (v_entry->>'unit_price') is not null then (v_entry->>'unit_price')::numeric(10,2) else null end,
        unapplied_amount = (v_entry->>'unapplied_amount')::numeric,
        amount = (v_entry->>'amount')::numeric(10,2),
        entry_type = (v_entry->>'entry_type')::text,
        line_discrepancy = coalesce((v_entry->>'line_discrepancy')::boolean, false),
        needs_review = false,
        confirmed_by_user = true
      where id = (v_entry->>'id')::uuid
        and page_id = p_page_id
        and store_id = v_page.store_id
        and confirmed_by_user = false;

      if not found then
        raise exception 'ENTRY_NOT_FOUND';
      end if;

      v_kept_ids := array_append(v_kept_ids, (v_entry->>'id')::uuid);
    else
      insert into public.entries (
        page_id,
        store_id,
        customer_id,
        item,
        quantity,
        unit_price,
        amount,
        unapplied_amount,
        entry_type,
        line_discrepancy,
        confidence,
        needs_review,
        confirmed_by_user
      ) values (
        p_page_id,
        v_page.store_id,
        v_customer_id,
        trim(v_entry->>'item'),
        case when (v_entry->>'quantity') is not null then (v_entry->>'quantity')::numeric(10,2) else null end,
        case when (v_entry->>'unit_price') is not null then (v_entry->>'unit_price')::numeric(10,2) else null end,
        (v_entry->>'amount')::numeric(10,2),
        (v_entry->>'unapplied_amount')::numeric,
        (v_entry->>'entry_type')::text,
        coalesce((v_entry->>'line_discrepancy')::boolean, false),
        1.00,
        false,
        true
      )
      returning id into v_new_entry_id;

      v_kept_ids := array_append(v_kept_ids, v_new_entry_id);
    end if;
  end loop;

  -- 3. Delete any unkept unconfirmed extracted rows (supporting user-initiated Remove Row)
  delete from public.entries
  where page_id = p_page_id
    and store_id = v_page.store_id
    and confirmed_by_user = false
    and not (id = any(v_kept_ids));

  -- 4. Authoritatively recompute page totals inside Postgres (never trust client JSON totals — OWASP A08)
  select coalesce(sum(amount), 0.00)::numeric(10,2)
  into v_computed_total
  from public.entries
  where page_id = p_page_id
    and store_id = v_page.store_id
    and confirmed_by_user = true;

  v_written_total := case
    when (p_payload->>'written_total') is not null then (p_payload->>'written_total')::numeric(10,2)
    else null
  end;

  v_has_discrepancy := (v_written_total is not null and v_computed_total <> v_written_total);

  -- 5. Mark page as confirmed with authoritative totals
  update public.pages
  set
    status = 'confirmed',
    computed_total = v_computed_total,
    written_total = v_written_total,
    has_page_discrepancy = v_has_discrepancy,
    confirmed_at = now()
  where id = p_page_id;

  -- 6. Calculate updated balances for affected customers
  if array_length(v_affected_customers, 1) > 0 then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'customer_id', bal.customer_id,
          'net_balance', bal.net_balance
        )
      ),
      '[]'::jsonb
    ) into v_balances
    from (
      select
        customer_id,
        coalesce(
          sum(case when entry_type = 'credit' then amount else 0 end) -
          sum(case when entry_type = 'payment' then amount - coalesce(unapplied_amount, 0) else 0 end),
          0
        ) as net_balance
      from public.entries
      where store_id = v_page.store_id
        and confirmed_by_user = true
        and customer_id is not null
        and customer_id = any(v_affected_customers)
      group by customer_id
    ) bal;
  end if;

  return jsonb_build_object(
    'success', true,
    'page_id', p_page_id,
    'status', 'confirmed',
    'computed_total', v_computed_total,
    'has_page_discrepancy', v_has_discrepancy,
    'balances', v_balances
  );
exception when raise_exception then
  if sqlerrm like 'OVERPAYMENT_REVIEW:%' then
    raise exception 'OVERPAYMENT_REVIEW:%:%', v_entry_index, split_part(sqlerrm, ':', 2);
  end if;
  raise;
end;
$$;

revoke all on function public.confirm_page(uuid, jsonb) from public, anon;
grant execute on function public.confirm_page(uuid, jsonb) to authenticated;
