alter table public.customers add column email_optional text;

create table public.reminder_dispatches (
  customer_id uuid not null references public.customers(id) on delete cascade,
  id uuid not null,
  balance_cycle text not null,
  channel text not null check (channel in ('sms', 'email')),
  status text not null check (status in ('reserved', 'submitted', 'failed', 'unknown')),
  message text,
  created_at timestamptz not null default now(),
  primary key (customer_id, id)
);

create index reminder_dispatches_customer_cycle on public.reminder_dispatches (customer_id, balance_cycle, created_at desc);
create index reminder_dispatches_message_expiry on public.reminder_dispatches (created_at) where message is not null;
alter table public.reminder_dispatches enable row level security;
alter table public.reminder_dispatches force row level security;
revoke all on public.reminder_dispatches from public, anon, authenticated;
grant select, insert, update on public.reminder_dispatches to service_role;

create function public.reserve_reminder(
  p_owner uuid, p_customer uuid, p_key uuid, p_channel text, p_message text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  store uuid;
  cycle text;
  outstanding numeric;
  attempts integer;
  latest timestamptz;
  previous text;
  now_at timestamptz := clock_timestamp();
  remaining integer;
  retry_at timestamptz;
  result text;
begin
  select s.id into store from public.stores s join public.customers c on c.store_id = s.id
    where s.owner_id = p_owner and c.id = p_customer for update of s;
  if not found then return jsonb_build_object('result', 'not_found'); end if;

  with movement as (
    select e.id, e.created_at, coalesce(p.page_date, (e.created_at at time zone 'Asia/Manila')::date) ledger_date,
      case e.entry_type when 'credit' then e.amount else -e.amount + coalesce(e.unapplied_amount, 0) end amount
    from public.entries e left join public.pages p on p.id = e.page_id
    where e.store_id = store and e.customer_id = p_customer and e.confirmed_by_user
      and e.entry_type in ('credit', 'payment')
  ), balances as (
    select id, ledger_date, created_at, sum(amount) over (order by ledger_date, created_at, id) balance
    from movement where ledger_date <= (now_at at time zone 'Asia/Manila')::date
  )
  select coalesce((select id::text from balances where balance <= 0 order by ledger_date desc, created_at desc, id desc limit 1), 'initial'),
    (select balance from balances order by ledger_date desc, created_at desc, id desc limit 1)
  into cycle, outstanding;

  select count(*), max(created_at) into attempts, latest from public.reminder_dispatches
    where customer_id = p_customer and balance_cycle = cycle and status <> 'failed';
  remaining := greatest(0, 3 - attempts);
  retry_at := case when latest + interval '10 minutes' > now_at then latest + interval '10 minutes' end;

  select status into previous from public.reminder_dispatches where customer_id = p_customer and id = p_key;
  if found then result := previous;
  elsif coalesce(outstanding, 0) <= 0 then result := 'no_balance';
  elsif p_key is null then result := 'status';
  elsif remaining = 0 then result := 'limit';
  elsif retry_at is not null then result := 'cooldown';
  else
    insert into public.reminder_dispatches (customer_id, id, balance_cycle, channel, status, message, created_at)
      values (p_customer, p_key, cycle, p_channel, 'reserved', p_message, now_at);
    result := 'created';
    remaining := remaining - 1;
    retry_at := now_at + interval '10 minutes';
  end if;

  return jsonb_build_object('result', result, 'remaining', remaining, 'retry_at', retry_at);
end;
$$;

create function public.expire_reminder_text() returns void language sql security invoker set search_path = '' as $$
  update public.reminder_dispatches set message = null where message is not null and created_at <= now() - interval '30 days';
  delete from public.reminders where created_at <= now() - interval '30 days';
$$;

revoke all on function public.reserve_reminder(uuid, uuid, uuid, text, text), public.expire_reminder_text() from public, anon, authenticated;
grant execute on function public.reserve_reminder(uuid, uuid, uuid, text, text), public.expire_reminder_text() to service_role;
