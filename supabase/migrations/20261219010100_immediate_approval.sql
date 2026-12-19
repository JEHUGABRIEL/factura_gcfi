begin;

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
     (new.status = 'rejected' and previous_status <> 'pending_approval') or
     (new.status = 'approved' and previous_status not in ('draft', 'pending_approval')) or
     (new.status = 'sent' and previous_status <> 'approved') or
     (new.status in ('paid','partial') and previous_status not in ('sent','partial','paid'))) then
    raise exception 'permission denied: transition % -> %', previous_status, new.status
      using errcode = '42501';
  end if;

  select email into strict actor_email from auth.users where id = actor;
  if nullif(actor_email, '') is null then
    raise exception 'Email de l’auteur requis' using errcode = '42501';
  end if;
  if previous_status = 'draft' and new.status = 'approved' then
    if new.approved_by is distinct from actor::text or new.approved_at is null
       or new.approval_requested_by is not null or new.approval_requested_at is not null then
      raise exception 'permission denied: approbation immédiate invalide' using errcode = '42501';
    end if;
    insert into public.invoice_history(invoice_id, action, user_id, user_email, changes)
      values (new.id, 'auto_approved', actor::text, actor_email, jsonb_build_object('reason', 'created_by_admin'));
  end if;
  insert into public.invoice_history(invoice_id, action, user_id, user_email, changes)
    values (new.id, 'status_changed', actor::text, actor_email,
      jsonb_build_object('status', jsonb_build_object('before', previous_status, 'after', new.status),
        'rejectionReason', new.rejection_reason, 'sentChannel', new.sent_channel));
  return new;
end;
$$;

drop policy if exists "invoice_history_insert_active" on public.invoice_history;
create policy "invoice_history_insert_active" on public.invoice_history
  for insert
  to authenticated
  with check (public.is_active_staff() and action not in ('status_changed', 'auto_approved') and not (coalesce(changes, '{}'::jsonb) ? 'status'));

commit;
