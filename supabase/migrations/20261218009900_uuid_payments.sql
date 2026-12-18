-- Même conversion déterministe que dans Dexie, y compris pour un appareil hors ligne.
create or replace function public.business_uuid(value text) returns uuid
language sql immutable strict set search_path='' as $$
  select case when value ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then value::uuid
    else (substr(h,1,12)||'8'||substr(h,14,3)||'a'||substr(h,18,15))::uuid end
  from (select encode(sha256(convert_to('factura:'||value,'UTF8')), 'hex') h) hash;
$$;

do $$
begin
  if exists(select from information_schema.columns where table_schema='public' and table_name='invoices' and column_name='id' and data_type='text') then
    alter table public.reminder_reads drop constraint reminder_reads_invoice_id_fkey;
    alter table public.push_deliveries drop constraint push_deliveries_invoice_id_fkey;
    alter table public.clients alter id type uuid using public.business_uuid(id);
    alter table public.products alter id type uuid using public.business_uuid(id);
    alter table public.invoices alter id type uuid using public.business_uuid(id), alter client_id type uuid using public.business_uuid(client_id);
    alter table public.invoice_history alter invoice_id type uuid using public.business_uuid(invoice_id);
    alter table public.reminder_reads alter invoice_id type uuid using public.business_uuid(invoice_id);
    alter table public.push_deliveries alter invoice_id type uuid using public.business_uuid(invoice_id);
    alter table public.reminder_reads add foreign key(invoice_id) references public.invoices(id) on delete cascade;
    alter table public.push_deliveries add foreign key(invoice_id) references public.invoices(id) on delete cascade;
    alter table public.invoices disable trigger user;
    update public.invoices set client_snapshot=jsonb_set(client_snapshot,'{id}',to_jsonb(public.business_uuid(client_snapshot->>'id')))
      where client_snapshot->>'id' is not null;
    update public.invoices set lines=(select jsonb_agg(case when line->>'productId' is null then line else
      jsonb_set(line,'{productId}',to_jsonb(public.business_uuid(line->>'productId'))) end order by pos)
      from jsonb_array_elements(lines) with ordinality as l(line,pos)) where jsonb_array_length(lines)>0;
    alter table public.invoices enable trigger user;
    alter table public.invoice_history disable trigger user;
    update public.invoice_history h set changes = (
      select jsonb_object_agg(k,case when k in ('fromInvoiceId','toInvoiceId','mergedFrom','mergedTo') and jsonb_typeof(v)='string'
        then to_jsonb(public.business_uuid(v#>>'{}')) else v end) from jsonb_each(h.changes) e(k,v))
      where changes ?| array['fromInvoiceId','toInvoiceId','mergedFrom','mergedTo'];
    alter table public.invoice_history enable trigger user;
  end if;
end $$;

alter table public.invoices add column if not exists payment_base_status text check(payment_base_status in ('sent','approved'));
create table if not exists public.payments(
 id uuid primary key default gen_random_uuid(), invoice_id uuid not null references public.invoices(id) on delete cascade,
 amount numeric not null check(amount > 0 and amount <= 9007199254740991 and amount=trunc(amount)),
 date timestamptz not null, payment_method text not null check(btrim(payment_method) <> ''),
 reference text, user_id uuid references auth.users(id), notes text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 deleted_at timestamptz, sync_status text not null default 'pending'
);
create index if not exists payments_invoice_idx on public.payments(invoice_id);
alter table public.payments enable row level security;
grant select, insert, update, delete on public.payments to authenticated;
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated using(public.is_active_staff());
drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments for insert to authenticated with check(public.is_active_staff() and (deleted_at is null or public.is_admin()) and (user_id=auth.uid() or public.is_admin()));
drop policy if exists payments_update on public.payments;
create policy payments_update on public.payments for update to authenticated using(public.is_active_staff() and (deleted_at is null or public.is_admin())) with check(public.is_active_staff() and (deleted_at is null or public.is_admin()));
drop policy if exists payments_delete on public.payments;
create policy payments_delete on public.payments for delete to authenticated using(public.is_admin());

create or replace function public.recalculate_payment_status() returns trigger language plpgsql security definer set search_path='' as $$
declare
 target uuid; inv public.invoices; paid numeric; base text; next_status text;
begin
 if tg_op='UPDATE' and old.deleted_at is not null and new.deleted_at is null then
   raise exception 'Ce paiement a été supprimé' using errcode='42501';
 end if;
 if tg_op='UPDATE' and (new.invoice_id<>old.invoice_id or new.id<>old.id or new.user_id is distinct from old.user_id) then
   raise exception 'Identité de paiement immuable' using errcode='42501';
 end if;
 target := case when tg_op='DELETE' then old.invoice_id else new.invoice_id end;
 select * into inv from public.invoices where id=target for no key update;
 if not found or inv.document_type='proforma' or inv.status not in ('approved','sent','partial','paid') then return null; end if;
 select coalesce(sum(amount),0) into paid from public.payments where invoice_id=target and deleted_at is null;
 base := case when inv.status in ('approved','sent') then inv.status else coalesce(inv.payment_base_status,'sent') end;
 next_status := case when paid=0 then base when paid>=inv.total then 'paid' else 'partial' end;
 if next_status<>inv.status then
   update public.invoices set status=next_status, payment_base_status=base, updated_at=now() where id=target;
 end if;
 return null;
end $$;
revoke all on function public.recalculate_payment_status() from public;
drop trigger if exists payments_recalculate on public.payments;
create trigger payments_recalculate after insert or update or delete on public.payments for each row execute function public.recalculate_payment_status();

create or replace function public.prepare_push_reminders(target_invoice text default null)
returns void language sql security definer set search_path='' as $$
  insert into public.push_deliveries(invoice_id,due_date,offset_days,subscription_id)
  select i.id,i.due_date,d.n,s.id from public.invoices i
  cross join (values (-2),(-1),(1),(2)) as d(n)
  cross join public.push_subscriptions s join public.profiles p on p.id=s.user_id
  where i.due_date=(now() at time zone 'Africa/Bangui')::date-d.n
    and i.reminders_enabled and i.deleted_at is null
    and (target_invoice is null or i.id::text=target_invoice)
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
    where d.state='pending' and (target_invoice is null or d.invoice_id::text=target_invoice)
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
  select d.invoice_id::text,d.due_date,d.offset_days,d.subscription_id,s.endpoint,s.keys,i.number,
    coalesce(case when i.client_type='walkin' then i.walkin_client->>'name' end,i.client_snapshot->>'name','—'),i.total
    from claimed d join public.invoices i on d.invoice_id=i.id join public.push_subscriptions s on d.subscription_id=s.id;
$$;

create or replace function public.finish_push_reminder(inv text,due date,off_days integer,sub uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.push_deliveries set state='accepted' where invoice_id::text=inv and due_date=due
    and offset_days=off_days and subscription_id=sub and state='claimed';
  if found then
    update public.invoices set reminders_sent=reminders_sent||jsonb_build_array(jsonb_build_object(
      'channel','push','offset',off_days,'sentAt',now(),'dueDate',due))
    where id::text=inv and due_date=due and not reminders_sent @> jsonb_build_array(jsonb_build_object(
      'channel','push','offset',off_days,'dueDate',due));
  end if;
end;
$$;
revoke all on function public.prepare_push_reminders(text),public.claim_push_reminders(text),
  public.finish_push_reminder(text,date,integer,uuid) from public,anon,authenticated;
grant execute on function public.prepare_push_reminders(text),public.claim_push_reminders(text),
  public.finish_push_reminder(text,date,integer,uuid) to service_role;


create or replace function public.audit_invoice_transition()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  previous_status text := case when tg_op = 'INSERT' then 'draft' else old.status end;
  actor uuid := auth.uid();
  actor_email text;
begin
  if previous_status = new.status then return new; end if;
  -- Les soumissions de brouillons en attente sur une ancienne version restent synchronisables.
  if not (pg_trigger_depth() = 2 and previous_status in ('approved','sent','partial','paid')
          and new.status in ('approved','sent','partial','paid') and public.is_active_staff())
     and (not public.is_active_staff() or
     (not public.is_admin() and (previous_status, new.status) not in (
       ('draft', 'ready'), ('ready', 'pending_approval'), ('draft', 'pending_approval')
     )) or
     (new.status = 'ready' and previous_status not in ('draft', 'rejected')) or
     (new.status = 'pending_approval' and previous_status not in ('draft', 'ready')) or
     (new.status in ('approved', 'rejected') and previous_status <> 'pending_approval') or
     (new.status = 'sent' and previous_status <> 'approved') or
     (new.status in ('paid','partial') and previous_status not in ('sent','partial','paid'))) then
    raise exception 'permission denied: transition % -> %', previous_status, new.status
      using errcode = '42501';
  end if;

  select email into strict actor_email from auth.users where id = actor;
  if nullif(actor_email, '') is null then
    raise exception 'Email de l’auteur requis' using errcode = '42501';
  end if;
  insert into public.invoice_history(invoice_id, action, user_id, user_email, changes)
    values (new.id, 'status_changed', actor::text, actor_email,
      jsonb_build_object('status', jsonb_build_object('before', previous_status, 'after', new.status),
        'rejectionReason', new.rejection_reason, 'sentChannel', new.sent_channel));
  return new;
end;
$$;

