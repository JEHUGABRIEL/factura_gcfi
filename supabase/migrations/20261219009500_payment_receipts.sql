create table if not exists public.payment_receipt_counters (
  receipt_year integer primary key check (receipt_year between 2000 and 9999),
  last_number integer not null check (last_number > 0)
);

create table if not exists public.payment_receipt_numbers (
  payment_id uuid primary key references public.payments(id) on delete cascade,
  receipt_year integer not null,
  receipt_sequence integer not null check (receipt_sequence > 0),
  receipt_number text not null unique,
  created_at timestamptz not null default now(),
  unique (receipt_year, receipt_sequence)
);

alter table public.payment_receipt_counters enable row level security;
alter table public.payment_receipt_numbers enable row level security;
revoke all on public.payment_receipt_counters, public.payment_receipt_numbers from public, anon, authenticated;
grant all on public.payment_receipt_counters, public.payment_receipt_numbers to service_role;

create or replace function public.get_or_create_payment_receipt_number(target_payment uuid)
returns text language plpgsql security definer set search_path='' as $$
declare
  payment_date timestamptz;
  receipt_year_value integer;
  receipt_sequence_value integer;
  existing_number text;
  created_number text;
begin
  select p.date into payment_date
  from public.payments p
  join public.invoices i on i.id = p.invoice_id
  where p.id = target_payment and p.deleted_at is null
    and i.deleted_at is null and i.document_type <> 'proforma'
    and i.status in ('approved', 'sent', 'partial', 'paid')
  for update of p;
  if not found then
    raise exception 'Paiement ou facture indisponible pour le reçu' using errcode='42501';
  end if;

  select r.receipt_number into existing_number
  from public.payment_receipt_numbers r where r.payment_id = target_payment;
  if found then return existing_number; end if;

  receipt_year_value := extract(year from payment_date at time zone 'Africa/Bangui')::integer;
  insert into public.payment_receipt_counters(receipt_year, last_number)
  values (receipt_year_value, 1)
  on conflict (receipt_year) do update
    set last_number = public.payment_receipt_counters.last_number + 1
  returning last_number into receipt_sequence_value;

  created_number := 'REC-' || receipt_year_value::text || '-' || lpad(receipt_sequence_value::text, 4, '0');
  insert into public.payment_receipt_numbers(payment_id, receipt_year, receipt_sequence, receipt_number)
  values (target_payment, receipt_year_value, receipt_sequence_value, created_number);
  return created_number;
end;
$$;
revoke all on function public.get_or_create_payment_receipt_number(uuid) from public, anon, authenticated;
grant execute on function public.get_or_create_payment_receipt_number(uuid) to service_role;
