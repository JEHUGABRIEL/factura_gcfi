begin;

alter table public.profiles add column if not exists password_was_reset boolean not null default false;

-- Une session révoquée ne peut plus utiliser son JWT sur les API métier.
create or replace function public.has_current_profile_session()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.sessions
    where user_id = auth.uid()
      and id::text = nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id'
  );
$$;
revoke all on function public.has_current_profile_session() from public;
grant execute on function public.has_current_profile_session() to authenticated;

create or replace function public.apply_temporary_password_reset()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (new.raw_app_meta_data -> 'factura_password_reset' ->> 'actor_id')::uuid;
  actor_role text;
begin
  select role into actor_role
  from public.profiles
  where id = actor_id and not disabled and not must_change_password
  for share;

  update public.profiles
  set must_change_password = true, password_was_reset = true
  where id = new.id and id <> actor_id and not disabled
    and ((role = 'secretary' and actor_role in ('admin', 'superadmin'))
      or (role = 'admin' and actor_role = 'superadmin'));

  if not found then
    raise exception 'Réinitialisation de ce compte interdite' using errcode = '42501';
  end if;

  delete from auth.sessions where user_id = new.id;
  return new;
end;
$$;
revoke all on function public.apply_temporary_password_reset() from public;
drop trigger if exists factura_temporary_password_reset on auth.users;
create trigger factura_temporary_password_reset
  after update of raw_app_meta_data on auth.users
  for each row when (
    new.raw_app_meta_data -> 'factura_password_reset' is not null
    and old.raw_app_meta_data -> 'factura_password_reset' is distinct from new.raw_app_meta_data -> 'factura_password_reset'
  )
  execute function public.apply_temporary_password_reset();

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
      and (not password_was_reset or public.has_current_profile_session())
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
      and (not password_was_reset or public.has_current_profile_session())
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
      and (not password_was_reset or public.has_current_profile_session())
  );
$$;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select
  to authenticated
  using (id = auth.uid() and (not password_was_reset or public.has_current_profile_session()));

drop policy if exists "profiles_select_secretary_for_admin" on public.profiles;
create policy "profiles_select_secretary_for_admin" on public.profiles
  for select to authenticated
  using (role = 'secretary' and public.is_admin());

commit;
