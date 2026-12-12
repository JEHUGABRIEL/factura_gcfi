alter table public.invoices
  add column if not exists due_date date,
  add column if not exists reminders_enabled boolean,
  add column if not exists reminder_offsets jsonb not null default '[-2,-1,1,2]',
  add column if not exists reminders_sent jsonb not null default '[]';
update public.invoices set reminders_enabled = (due_date is not null) where reminders_enabled is null;
create or replace function public.default_invoice_reminders()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.reminders_enabled := new.due_date is not null and coalesce(new.reminders_enabled, true);
  return new;
end;
$$;
drop trigger if exists invoice_reminder_defaults on public.invoices;
create trigger invoice_reminder_defaults before insert or update of due_date, reminders_enabled on public.invoices
for each row execute function public.default_invoice_reminders();
alter table public.invoices alter column reminders_enabled set not null;

-- Ticket 79. Ces opérations peuvent être rejouées sans effacer les abonnements.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) between 10 and 4096 and endpoint like 'https://%'),
  keys jsonb not null check (jsonb_typeof(keys) = 'object' and keys ?& array['p256dh','auth']),
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;
grant select, delete on public.push_subscriptions to service_role;
drop policy if exists "push_personnel" on public.push_subscriptions;
create policy "push_personnel" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.push_deliveries (
  invoice_id text not null references public.invoices(id) on delete cascade,
  due_date date not null, offset_days integer not null,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending','claimed','accepted')),
  primary key (invoice_id,due_date,offset_days,subscription_id)
);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from public, anon, authenticated;

grant select, update(state) on public.push_deliveries to service_role;

create or replace function public.prepare_push_reminders(target_invoice text default null)
returns void language sql security definer set search_path='' as $$
  insert into public.push_deliveries(invoice_id,due_date,offset_days,subscription_id)
  select i.id,i.due_date,d.n,s.id from public.invoices i
  cross join (values (-2),(-1),(1),(2)) as d(n)
  cross join public.push_subscriptions s join public.profiles p on p.id=s.user_id
  where i.due_date=(now() at time zone 'Africa/Bangui')::date-d.n
    and i.reminders_enabled and i.deleted_at is null
    and (target_invoice is null or i.id=target_invoice)
    and i.reminder_offsets @> jsonb_build_array(d.n)
    and not exists (select 1 from jsonb_array_elements(i.reminders_sent) e
      where e->>'channel'='push' and e->>'offset'=d.n::text
        and coalesce(e->>'dueDate',i.due_date::text)=i.due_date::text)
    and not p.disabled and p.role in ('secretary','admin','superadmin')
  on conflict do nothing;
$$;

create or replace function public.claim_push_reminders(target_invoice text default null)
returns table(invoice_id text,due_date date,offset_days integer,subscription_id uuid,
  endpoint text,keys jsonb,number text,client text,total numeric)
language sql security definer set search_path='' as $$
  with candidates as (
    select d.* from public.push_deliveries d join public.invoices i on i.id=d.invoice_id
    join public.push_subscriptions s on s.id=d.subscription_id join public.profiles p on p.id=s.user_id
    where d.state='pending' and (target_invoice is null or d.invoice_id=target_invoice)
      and not p.disabled and p.role in ('admin','superadmin','secretary')
      and i.deleted_at is null and i.reminders_enabled and i.due_date=d.due_date
      and i.reminder_offsets @> jsonb_build_array(d.offset_days)
      and d.due_date+d.offset_days=(now() at time zone 'Africa/Bangui')::date
    order by d.invoice_id,d.subscription_id limit 12 for update of d skip locked
  ), claimed as (
    update public.push_deliveries d set state='claimed' from candidates c
    where (d.invoice_id,d.due_date,d.offset_days,d.subscription_id)
      =(c.invoice_id,c.due_date,c.offset_days,c.subscription_id) returning d.*
  )
  select d.invoice_id,d.due_date,d.offset_days,d.subscription_id,s.endpoint,s.keys,i.number,
    coalesce(case when i.client_type='walkin' then i.walkin_client->>'name' end,i.client_snapshot->>'name','—'),i.total
    from claimed d join public.invoices i on d.invoice_id=i.id join public.push_subscriptions s on d.subscription_id=s.id;
$$;

create or replace function public.finish_push_reminder(inv text,due date,off_days integer,sub uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.push_deliveries set state='accepted' where invoice_id=inv and due_date=due
    and offset_days=off_days and subscription_id=sub and state='claimed';
  if found then
    update public.invoices set reminders_sent=reminders_sent||jsonb_build_array(jsonb_build_object(
      'channel','push','offset',off_days,'sentAt',now(),'dueDate',due))
    where id=inv and due_date=due and not reminders_sent @> jsonb_build_array(jsonb_build_object(
      'channel','push','offset',off_days,'dueDate',due));
  end if;
end;
$$;
revoke all on function public.prepare_push_reminders(text),public.claim_push_reminders(text),
  public.finish_push_reminder(text,date,integer,uuid) from public,anon,authenticated;
grant execute on function public.prepare_push_reminders(text),public.claim_push_reminders(text),
  public.finish_push_reminder(text,date,integer,uuid) to service_role;
