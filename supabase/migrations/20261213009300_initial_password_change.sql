begin;

alter table public.profiles add column if not exists must_change_password boolean not null default false;

create or replace function public.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', '') = 'aal2' and exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'superadmin'
      and disabled = false
      and must_change_password = false
  );
$$;

create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and disabled = false
      and must_change_password = false
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', '') = 'aal2' and exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('admin', 'superadmin')
      and disabled = false
      and must_change_password = false
  );
$$;

-- Le changement réel dans Supabase Auth libère le compte dans la même transaction.
create or replace function public.complete_initial_password_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set must_change_password = false
  where id = new.id and must_change_password;
  return new;
end;
$$;
revoke all on function public.complete_initial_password_change() from public;
drop trigger if exists factura_initial_password_change on auth.users;
create trigger factura_initial_password_change
  after update of encrypted_password on auth.users
  for each row when (new.encrypted_password is not null and old.encrypted_password is distinct from new.encrypted_password)
  execute function public.complete_initial_password_change();

drop policy if exists "push_personnel" on public.push_subscriptions;
create policy "push_personnel" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid() and public.is_active_staff()) with check (user_id = auth.uid() and public.is_active_staff());

commit;
