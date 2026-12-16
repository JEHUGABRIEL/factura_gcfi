begin;

alter table public.invoices drop constraint if exists invoices_status_check;
alter table public.invoices
  add constraint invoices_status_check check (
    status in (
      'draft',
      'ready',
      'pending_approval',
      'approved',
      'rejected',
      'sent',
      'paid',
      'partial',
      'cancelled',
      'converted'
    )
  );

drop policy if exists "invoices_insert_active" on public.invoices;
drop policy if exists "invoices_update_by_role" on public.invoices;
create policy "invoices_insert_active" on public.invoices
  for insert
  to authenticated
  with check (
    public.is_active_staff()
    -- Ticket 73.G : un compte non administrateur ne peut créer qu'un
    -- brouillon, un document prêt à imprimer ou une soumission, jamais une facture déjà approuvée ou
    -- envoyée par un insert direct (contournement de l'UI).
    and (public.is_admin() or status in ('draft', 'ready', 'pending_approval'))
  );

create policy "invoices_update_by_role" on public.invoices
  for update
  to authenticated
  using (
    public.is_admin()
    or (
      public.is_active_staff()
      and status in ('draft', 'ready')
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
      and status in ('draft', 'ready', 'pending_approval')
      and deleted_at is null
    )
  );

-- Contrôle OLD/NEW après résolution d'un éventuel INSERT ... ON CONFLICT.
-- Le trigger AFTER ne traite que l'opération réellement effectuée.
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
  if not public.is_active_staff() or
     (not public.is_admin() and (previous_status, new.status) not in (
       ('draft', 'ready'), ('ready', 'pending_approval'), ('draft', 'pending_approval')
     )) or
     (new.status = 'ready' and previous_status <> 'draft') or
     (new.status = 'pending_approval' and previous_status not in ('draft', 'ready')) or
     (new.status in ('approved', 'rejected') and previous_status <> 'pending_approval') or
     (new.status = 'sent' and previous_status <> 'approved') or
     (new.status in ('paid','partial') and previous_status not in ('sent','partial','paid')) then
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

revoke all on function public.audit_invoice_transition() from public;
drop trigger if exists invoice_transition_audit on public.invoices;
create trigger invoice_transition_audit after insert or update of status on public.invoices
  for each row execute function public.audit_invoice_transition();

-- Avant le WITH CHECK de RLS : réponse 42501 explicite sur une décision interdite.
create or replace function public.check_secretary_invoice()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.id <> old.id then
    raise exception 'permission denied: identifiant de facture immuable' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.status = 'draft' and old.status <> 'draft' then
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
revoke all on function public.check_secretary_invoice() from public;
drop trigger if exists secretary_invoice_guard on public.invoices;
create trigger secretary_invoice_guard before insert or update on public.invoices
  for each row execute function public.check_secretary_invoice();

commit;
