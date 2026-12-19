begin;

drop policy if exists invoices_cancel_secretary on public.invoices;
create policy invoices_cancel_secretary on public.invoices for update to authenticated
  using (public.is_active_staff() and deleted_at is null and status in ('draft','ready','pending_approval','rejected','approved','sent','converted')
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'secretary'))
  with check (public.is_active_staff() and deleted_at is null and status = 'cancelled'
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'secretary'));

create or replace function public.check_secretary_invoice()
returns trigger language plpgsql set search_path = ''
as $$
declare
  metadata_columns constant text[] := array[
    'status', 'updated_at', 'sync_status', 'reminders_sent',
    'approval_requested_by', 'approval_requested_at', 'approved_by', 'approved_at',
    'rejection_reason', 'sent_at', 'sent_by', 'sent_channel', 'client_snapshot'
  ];
begin
  if tg_op = 'UPDATE' and new.id <> old.id then
    raise exception 'permission denied: identifiant de facture immuable' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.status = 'cancelled' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'pending_approval' and (
    (to_jsonb(new) - metadata_columns) is distinct from (to_jsonb(old) - metadata_columns)
    or (new.client_snapshot - 'syncStatus') is distinct from (old.client_snapshot - 'syncStatus')
  ) then
    raise exception 'permission denied: contenu verrouillé pendant l’approbation' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.status in ('draft', 'ready') and old.status <> new.status then
    new.approved_by := null;
    new.approved_at := null;
    new.rejection_reason := null;
    new.approval_requested_by := null;
    new.approval_requested_at := null;
    new.sent_at := null;
    new.sent_by := null;
    new.sent_channel := null;
  end if;
  if current_user = 'authenticated' and not public.is_admin() then
    if tg_op = 'UPDATE' and old.status = 'rejected' and new.status = 'rejected' then
      if row(new.deleted_at, new.approved_at, new.approved_by, new.rejection_reason,
        new.approval_requested_at, new.approval_requested_by, new.sent_at, new.sent_by, new.sent_channel)
        is distinct from row(old.deleted_at, old.approved_at, old.approved_by, old.rejection_reason,
        old.approval_requested_at, old.approval_requested_by, old.sent_at, old.sent_by, old.sent_channel) then
        raise exception 'permission denied: les métadonnées de décision sont protégées' using errcode = '42501';
      end if;
      return new;
    end if;
    if tg_op = 'UPDATE' and old.status = 'ready' then
      -- Une secrétaire peut soumettre un document terminé sans toucher à son contenu.
      if new.status <> 'pending_approval' or
         (to_jsonb(new) - array['status', 'updated_at', 'sync_status', 'approval_requested_by', 'approval_requested_at'])
           is distinct from
         (to_jsonb(old) - array['status', 'updated_at', 'sync_status', 'approval_requested_by', 'approval_requested_at']) then
        raise exception 'permission denied: seule la soumission pour envoi est autorisée' using errcode = '42501';
      end if;
    end if;
    if new.status not in ('draft', 'ready', 'pending_approval') or new.deleted_at is not null or
       new.approved_by is not null or new.approved_at is not null or
       new.rejection_reason is not null or new.sent_at is not null or
       new.sent_by is not null or new.sent_channel is not null then
      raise exception 'permission denied: décision réservée aux administrateurs' using errcode = '42501';
    end if;
    if new.status = 'pending_approval' then
      new.approval_requested_by := auth.uid()::text;
      new.approval_requested_at := now();
    else
      new.approval_requested_by := null;
      new.approval_requested_at := null;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.guard_locked_invoice()
returns trigger language plpgsql set search_path = '' as $$
declare
  before_row jsonb;
  after_row jsonb;
  fields text[];
begin
  if tg_op = 'INSERT' then
    if new.status = 'cancelled' or new.cancelled_at is not null
      or new.cancelled_by is not null or new.cancellation_reason is not null then
      raise exception 'Annulation invalide.' using errcode = '42501';
    end if;
    if new.document_type = 'proforma' then
      new.payment_method := null;
      new.payment_details := null;
    end if;
    return new;
  end if;


  if tg_op = 'UPDATE' and new.status = 'cancelled' and old.status <> 'cancelled' then
    if old.status in ('partial','paid') then
      raise exception 'Un document partiellement ou entièrement payé ne peut pas être annulé.' using errcode = '42501';
    end if;

    fields := array['status','cancelled_at','cancelled_by','cancellation_reason','updated_at','sync_status'];
    if public.is_active_staff() and old.deleted_at is null
      and old.status in ('draft','ready','pending_approval','rejected','approved','sent','converted')
      and new.cancelled_at is not null and nullif(new.cancelled_by, '') is not null
      and char_length(btrim(new.cancellation_reason)) >= 10
      and to_jsonb(new) - fields = to_jsonb(old) - fields then
      new.cancellation_reason := btrim(new.cancellation_reason);
      return new;
    end if;
    raise exception 'Annulation invalide.' using errcode = '42501';
  end if;

  if old.status = 'ready' then
    if tg_op = 'DELETE' then
      raise exception 'Document prêt à imprimer verrouillé.' using errcode = '42501';
    end if;
    before_row := to_jsonb(old);
    after_row := to_jsonb(new);
    if before_row = after_row then return new; end if;
    if new.status = 'pending_approval' and public.is_active_staff() then
      fields := array['status','updated_at','sync_status','approval_requested_by','approval_requested_at'];
    elsif new.status = 'converted' and old.document_type = 'proforma' and public.is_admin() then
      fields := array['status','updated_at'];
    elsif current_user <> 'authenticated' and new.status = 'ready' then
      fields := array['reminders_sent'];
    end if;
    if fields is not null and after_row - fields = before_row - fields then return new; end if;
    raise exception 'Document prêt à imprimer verrouillé.' using errcode = '42501';
  end if;

  if old.status not in ('approved','sent','partial','paid','converted','cancelled') then
    if old.status = 'pending_approval' and tg_op = 'DELETE' then
      raise exception 'Dossier en attente d’approbation verrouillé.' using errcode = '42501';
    end if;
    if tg_op = 'DELETE' then return old; end if;
    if old.status = 'pending_approval' and new.status not in ('pending_approval','approved','rejected') then
      raise exception 'Décidez de l’approbation avant toute correction.' using errcode = '42501';
    end if;
    if new.status = 'cancelled' or new.cancelled_at is not null
      or new.cancelled_by is not null or new.cancellation_reason is not null then
      raise exception 'Annulation invalide.' using errcode = '42501';
    end if;
    if old.status in ('draft', 'rejected') and new.document_type = 'proforma' then
      new.payment_method := null;
      new.payment_details := null;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'Document verrouillé. Annulez-le pour le corriger.' using errcode = '42501';
  end if;

  before_row := to_jsonb(old);
  after_row := to_jsonb(new);
  if before_row = after_row then return new; end if;

  if old.status in ('approved','sent','partial','paid') and new.status in ('approved','sent','partial','paid')
    and pg_trigger_depth() = 2 and current_user <> 'authenticated' then
    fields := array['status','payment_base_status','updated_at'];
  elsif old.status in ('approved','sent') and new.status = 'sent' and public.is_admin()
    and new.sent_at is not null and new.sent_by = auth.uid()::text
    and new.sent_channel in ('download','email','whatsapp') then
    fields := array['status','sent_at','sent_by','sent_channel','updated_at'];
  elsif old.document_type = 'proforma' and old.status in ('approved','sent')
    and new.status = 'converted' and public.is_admin() then
    fields := array['status','updated_at'];
  elsif current_user <> 'authenticated' and old.status <> 'cancelled' then
    fields := array['reminders_sent'];
  end if;
  if fields is not null and after_row - fields = before_row - fields then return new; end if;
  raise exception 'Document verrouillé. Annulez-le pour le corriger.' using errcode = '42501';
end;
$$;

commit;
