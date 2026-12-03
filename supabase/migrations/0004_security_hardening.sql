-- Migration 0004: OWASP Top 10:2021 Security Hardening Baseline (SAM Phase 1)
-- Compliant with supabase-postgres-best-practices (security-rls-basics, security-rls-performance, security-privileges)
-- Covers:
--   A01 Broken Access Control: Least-privilege grants, TO authenticated RLS, FORCE RLS, confirmed-row immutability, RPC auth
--   A04 Insecure Design: Serverless-safe Postgres rate limiting, Storage bucket MIME & size limits
--   A08 Software & Data Integrity: Authoritative SQL total recomputation in confirm_page
--   A09 Logging & Monitoring: Append-only audit_logs table

-- ============================================================================
-- 1. LEAST-PRIVILEGE GRANTS (OWASP A01 / A05)
-- ============================================================================
revoke all on public.stores from public, anon;
revoke all on public.customers from public, anon;
revoke all on public.pages from public, anon;
revoke all on public.entries from public, anon;
revoke all on public.reminders from public, anon;

grant select, insert, update on public.stores to authenticated;
grant select, insert, update on public.customers to authenticated;
grant select, insert, update on public.pages to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
grant select, insert on public.reminders to authenticated;

-- ============================================================================
-- 2. FORCE RLS & SCOPE POLICIES EXPLICITLY TO `authenticated` (OWASP A01)
-- ============================================================================
alter table public.stores force row level security;
alter table public.customers force row level security;
alter table public.pages force row level security;
alter table public.entries force row level security;
alter table public.reminders force row level security;

drop policy if exists "Owners manage their stores" on public.stores;
create policy "Owners manage their stores"
  on public.stores
  for all
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "Owners manage store customers" on public.customers;
create policy "Owners manage store customers"
  on public.customers
  for all
  to authenticated
  using (store_id in (select id from public.stores where owner_id = (select auth.uid())))
  with check (store_id in (select id from public.stores where owner_id = (select auth.uid())));

drop policy if exists "Owners manage store pages" on public.pages;
create policy "Owners manage store pages"
  on public.pages
  for all
  to authenticated
  using (store_id in (select id from public.stores where owner_id = (select auth.uid())))
  with check (store_id in (select id from public.stores where owner_id = (select auth.uid())));

drop policy if exists "Owners manage store entries" on public.entries;
create policy "Owners manage store entries"
  on public.entries
  for all
  to authenticated
  using (store_id in (select id from public.stores where owner_id = (select auth.uid())))
  with check (store_id in (select id from public.stores where owner_id = (select auth.uid())));

drop policy if exists "Owners manage store reminders" on public.reminders;
create policy "Owners manage store reminders"
  on public.reminders
  for all
  to authenticated
  using (store_id in (select id from public.stores where owner_id = (select auth.uid())))
  with check (store_id in (select id from public.stores where owner_id = (select auth.uid())));

-- ============================================================================
-- 3. CONFIRMED LEDGER IMMUTABILITY TRIGGERS (OWASP A01 / A08)
-- ============================================================================
create or replace function public.prevent_confirmed_page_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'confirmed' and coalesce(auth.role(), '') in ('authenticated', 'anon') then
    raise exception 'CONFIRMED_PAGE_IMMUTABLE: Confirmed notebook pages cannot be modified or deleted.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_confirmed_page_mutation on public.pages;
create trigger trg_prevent_confirmed_page_mutation
  before update or delete on public.pages
  for each row
  execute function public.prevent_confirmed_page_mutation();

create or replace function public.prevent_confirmed_entry_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.confirmed_by_user = true and coalesce(auth.role(), '') in ('authenticated', 'anon') then
    raise exception 'CONFIRMED_ENTRY_IMMUTABLE: Confirmed ledger entries cannot be modified or deleted.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_confirmed_entry_mutation on public.entries;
create trigger trg_prevent_confirmed_entry_mutation
  before update or delete on public.entries
  for each row
  execute function public.prevent_confirmed_entry_mutation();

-- ============================================================================
-- 4. HARDENED ATOMIC `confirm_page` RPC (OWASP A01 / A08)
--    - Restricts EXECUTE to authenticated only (revokes PUBLIC/anon)
--    - Enforces strict needs_review -> confirmed state transition
--    - Validates every customer_id belongs to v_page.store_id
--    - Authoritatively recomputes computed_total & has_page_discrepancy in SQL
-- ============================================================================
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

  -- 2. Process each entry in the human-reviewed payload
  for v_entry in select * from jsonb_array_elements(v_entries_json)
  loop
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
          sum(case when entry_type = 'payment' then amount else 0 end),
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
end;
$$;

revoke all on function public.confirm_page(uuid, jsonb) from public, anon;
grant execute on function public.confirm_page(uuid, jsonb) to authenticated;

-- ============================================================================
-- 5. STORAGE BUCKET HARDENING: `notebook-pages` (OWASP A02 / A04)
--    Allows AES-256-GCM encrypted binary envelopes + legacy JPEG/PNG/WebP;
--    blocks SVG, HTML, JS, executables, and files > 10 MB at Storage layer.
-- ============================================================================
update storage.buckets
set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array[
    'application/octet-stream',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
where id = 'notebook-pages';

-- ============================================================================
-- 6. SERVERLESS POSTGRES RATE LIMITER (OWASP A04)
-- ============================================================================
create table if not exists public.rate_limits (
  key text primary key,
  count integer not null default 1 check (count >= 0),
  reset_at timestamptz not null
);

create index if not exists idx_rate_limits_reset_at on public.rate_limits(reset_at);

alter table public.rate_limits enable row level security;
alter table public.rate_limits force row level security;
revoke all on public.rate_limits from public, anon, authenticated;

create or replace function public.check_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_reset_at timestamptz;
  v_count integer;
  v_retry integer;
begin
  if p_key is null or char_length(trim(p_key)) = 0 or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'INVALID_RATE_LIMIT_ARGS';
  end if;

  -- Prune stale rows opportunistically
  delete from public.rate_limits
  where reset_at < v_now - interval '1 day';

  insert into public.rate_limits as rl (key, count, reset_at)
  values (p_key, 1, v_now + make_interval(secs => p_window_seconds))
  on conflict (key) do update
    set
      count = case
        when rl.reset_at <= v_now then 1
        else rl.count + 1
      end,
      reset_at = case
        when rl.reset_at <= v_now then v_now + make_interval(secs => p_window_seconds)
        else rl.reset_at
      end
  returning count, reset_at into v_count, v_reset_at;

  if v_count > p_limit then
    v_retry := greatest(1, ceil(extract(epoch from (v_reset_at - v_now)))::integer);
    return jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'retry_after_seconds', v_retry
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'remaining', greatest(0, p_limit - v_count),
    'retry_after_seconds', 0
  );
end;
$$;

revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

-- ============================================================================
-- 7. APPEND-ONLY SECURITY AUDIT LOGS (OWASP A09)
-- ============================================================================
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  store_id uuid references public.stores(id) on delete set null,
  action text not null check (char_length(trim(action)) > 0),
  target_type text,
  target_id text,
  status text not null check (status in ('success', 'denied', 'error')),
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists idx_audit_logs_store_occurred on public.audit_logs(store_id, occurred_at desc);
create index if not exists idx_audit_logs_actor_occurred on public.audit_logs(actor_id, occurred_at desc);

alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

revoke all on public.audit_logs from public, anon;
grant select, insert on public.audit_logs to authenticated;

drop policy if exists "Owners read store audit logs" on public.audit_logs;
create policy "Owners read store audit logs"
  on public.audit_logs
  for select
  to authenticated
  using (
    actor_id = (select auth.uid())
    or store_id in (select id from public.stores where owner_id = (select auth.uid()))
  );

drop policy if exists "Owners append own audit logs" on public.audit_logs;
create policy "Owners append own audit logs"
  on public.audit_logs
  for insert
  to authenticated
  with check (
    actor_id = (select auth.uid())
    and (
      store_id is null
      or store_id in (select id from public.stores where owner_id = (select auth.uid()))
    )
  );

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    raise exception 'AUDIT_LOG_IMMUTABLE: Audit logs are append-only.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_audit_log_mutation on public.audit_logs;
create trigger trg_prevent_audit_log_mutation
  before update or delete on public.audit_logs
  for each row
  execute function public.prevent_audit_log_mutation();
