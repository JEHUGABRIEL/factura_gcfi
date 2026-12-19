begin;

drop policy if exists "invoices_update_by_role" on public.invoices;

create policy "invoices_update_by_role" on public.invoices
  for update
  to authenticated
  using (
    public.is_admin()
    or (
      public.is_active_staff()
      and status in ('draft', 'ready', 'rejected')
      and deleted_at is null
    )
  )
  with check (
    public.is_admin()
    or (
      public.is_active_staff()
      -- Circuit de validation (tickets 73 et 73.G) : approuver ou rejeter
      -- est une décision d'administrateur. Un compte non admin ne peut
      -- écrire que `draft`, `ready` ou `pending_approval` — donc ni `approved`,
      -- ni `rejected`, ni `sent`, ni `paid` par un appel direct à PostgREST.
      and status in ('draft', 'ready', 'pending_approval', 'rejected')
      and deleted_at is null
    )
  );

drop policy if exists "invoices_delete_admin" on public.invoices;

create policy "invoices_delete_admin" on public.invoices
  for delete
  to authenticated
  using (public.is_admin() and status in ('draft', 'rejected'));

create or replace function public.audit_invoice_transition()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  previous_status text := case when tg_op = 'INSERT' then 'draft' else old.status end;
  actor uuid := auth.uid();
  actor_email text;
begin
  if previous_status = new.status then return new; end if;
  if new.status = 'cancelled' then
    select email into strict actor_email from auth.users where id = actor;
    if actor_email is null or new.cancelled_by is distinct from actor_email then
      raise exception 'Identité d’annulation invalide.' using errcode = '42501';
    end if;
    insert into public.invoice_history(invoice_id, action, user_id, user_email, changes)
      values (new.id, 'cancelled', actor::text, actor_email, jsonb_build_object('reason', new.cancellation_reason));
    return new;
  end if;
  -- Les soumissions de brouillons en attente sur une ancienne version restent synchronisables.
  if not (pg_trigger_depth() = 2 and previous_status in ('approved','sent','partial','paid')
          and new.status in ('approved','sent','partial','paid') and public.is_active_staff())
     and (not public.is_active_staff() or
     (not public.is_admin() and (previous_status, new.status) not in (
       ('draft', 'ready'), ('rejected', 'ready'), ('ready', 'pending_approval'), ('draft', 'pending_approval')
     )) or
     (new.status = 'ready' and previous_status not in ('draft', 'rejected')) or
     (new.status = 'pending_approval' and previous_status not in ('draft', 'ready')) or
     (new.status = 'rejected' and previous_status <> 'pending_approval') or
     (new.status = 'approved' and previous_status <> 'pending_approval') or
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
  if tg_op = 'UPDATE' and new.status = 'cancelled' then return new; end if;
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

  if new.status = 'cancelled' and old.status <> 'cancelled' then
    if old.status = 'paid' then
      raise exception 'Cette facture est payée. Créez un avoir ou contactez un administrateur.' using errcode = '42501';
    end if;
    fields := array['status','cancelled_at','cancelled_by','cancellation_reason','updated_at','sync_status'];
    if public.is_active_staff() and old.deleted_at is null and (
      (public.is_admin() and old.status in ('approved','sent','partial','converted'))
      or (old.status in ('approved','sent','partial') and exists (
        select 1 from public.profiles where id = auth.uid() and role = 'secretary'
      ))
    ) and new.cancelled_at is not null and nullif(new.cancelled_by, '') is not null
      and char_length(btrim(new.cancellation_reason)) >= 10
      and after_row - fields = before_row - fields then
      new.cancellation_reason := btrim(new.cancellation_reason);
      return new;
    end if;
  elsif old.status in ('approved','sent','partial','paid') and new.status in ('approved','sent','partial','paid')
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
