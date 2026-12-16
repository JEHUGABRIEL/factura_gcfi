begin;

-- Seules les vérifications effectuées par le serveur alimentent le compteur.
create schema if not exists factura_auth;
revoke all on schema factura_auth from public, anon, authenticated;

create table if not exists factura_auth.password_login_limits (
  identifier bytea primary key,
  failures timestamptz[] not null default '{}',
  blocked_until timestamptz,
  attempt_id uuid,
  attempt_expires_at timestamptz,
  expires_at timestamptz not null
);
alter table factura_auth.password_login_limits enable row level security;
revoke all on factura_auth.password_login_limits from public, anon, authenticated;
create index if not exists password_login_limits_expiration
  on factura_auth.password_login_limits (expires_at);

create or replace function factura_auth.login_identifier(email text)
returns bytea language sql immutable strict set search_path = '' as $$
  select sha256(convert_to(lower(btrim(email)), 'UTF8'));
$$;
revoke all on function factura_auth.login_identifier(text) from public;

create or replace function public.begin_password_login(login_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  login_key bytea := factura_auth.login_identifier(login_email);
  entry factura_auth.password_login_limits;
  current_time_at timestamptz;
  next_attempt uuid := gen_random_uuid();
  wait_until timestamptz;
begin
  -- Purge progressive des compteurs expirés, sans verrouiller une connexion active.
  delete from factura_auth.password_login_limits
    where identifier in (
      select identifier from factura_auth.password_login_limits
      where expires_at < clock_timestamp()
      order by expires_at limit 20 for update skip locked
    );

  insert into factura_auth.password_login_limits (identifier, expires_at)
    values (login_key, clock_timestamp() + interval '30 seconds')
    on conflict (identifier) do update set identifier = excluded.identifier
    returning * into entry;

  current_time_at := clock_timestamp();
  wait_until := greatest(entry.blocked_until, entry.attempt_expires_at);
  if wait_until > current_time_at then
    return jsonb_build_object(
      'retry_after', ceil(extract(epoch from (wait_until - current_time_at)))::integer
    );
  end if;

  update factura_auth.password_login_limits
    set attempt_id = next_attempt,
        attempt_expires_at = current_time_at + interval '30 seconds',
        expires_at = greatest(expires_at, current_time_at + interval '30 seconds')
    where identifier = login_key;

  return jsonb_build_object('attempt_id', next_attempt);
end;
$$;

create or replace function public.finish_password_login(
  login_email text, login_attempt_id uuid, login_outcome text
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  login_key bytea := factura_auth.login_identifier(login_email);
  entry factura_auth.password_login_limits;
  current_time_at timestamptz;
  recent_failures timestamptz[] := '{}';
  block_end timestamptz;
begin
  if login_outcome is null or login_outcome not in ('success', 'invalid', 'unavailable') then
    raise exception 'Résultat de connexion invalide';
  end if;

  select * into entry from factura_auth.password_login_limits
    where identifier = login_key for update;
  current_time_at := clock_timestamp();
  if not found or login_attempt_id is null or entry.attempt_id is distinct from login_attempt_id
      or entry.attempt_expires_at is null or entry.attempt_expires_at <= current_time_at then
    return null;
  end if;

  if login_outcome <> 'success' then
    select array(
      select failed_at from unnest(entry.failures) as f(failed_at)
      where failed_at > current_time_at - interval '15 minutes'
      order by failed_at
    ) into recent_failures;
  end if;
  if login_outcome = 'invalid' then
    recent_failures := array_append(recent_failures, current_time_at);
    if cardinality(recent_failures) >= 5 then
      block_end := current_time_at + interval '15 minutes';
    end if;
  end if;

  update factura_auth.password_login_limits
    set failures = recent_failures,
        blocked_until = block_end,
        attempt_id = null,
        attempt_expires_at = null,
        expires_at = greatest(
          current_time_at,
          recent_failures[cardinality(recent_failures)] + interval '15 minutes',
          block_end
        )
    where identifier = login_key;
  return case when block_end is null then 0 else 900 end;
end;
$$;

revoke all on function public.begin_password_login(text),
  public.finish_password_login(text, uuid, text) from public, anon, authenticated;
grant execute on function public.begin_password_login(text),
  public.finish_password_login(text, uuid, text) to service_role;

-- Disponible sur Free : bloque aussi l'émission d'une nouvelle session par
-- mot de passe pendant le verrouillage. Le renouvellement et la MFA continuent.
create or replace function public.check_password_login_lock(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if event->>'authentication_method' = 'password' and exists (
    select 1 from factura_auth.password_login_limits
    where identifier = factura_auth.login_identifier(event->'claims'->>'email')
      and blocked_until > statement_timestamp()
  ) then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 429,
      'message', 'Trop de tentatives. Patientez avant de réessayer.'
    ));
  end if;
  return event;
end;
$$;

revoke all on function public.check_password_login_lock(jsonb)
  from public, anon, authenticated, service_role;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.check_password_login_lock(jsonb) to supabase_auth_admin;

commit;
