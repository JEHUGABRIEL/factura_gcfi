begin;
create table if not exists public.reminder_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  invoice_id text not null references public.invoices(id) on delete cascade,
  offset_days integer not null,
  read_at timestamptz not null default now(),
  primary key (user_id, invoice_id, offset_days)
);
alter table public.reminder_reads enable row level security;
revoke all on public.reminder_reads from anon, authenticated;
grant select, insert on public.reminder_reads to authenticated;
drop policy if exists "reminder_reads_select" on public.reminder_reads;
create policy "reminder_reads_select" on public.reminder_reads for select to authenticated
  using (user_id = auth.uid() and public.is_active_staff());
drop policy if exists "reminder_reads_insert" on public.reminder_reads;
create policy "reminder_reads_insert" on public.reminder_reads for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_staff());
notify pgrst, 'reload schema';
commit;
