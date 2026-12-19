-- Seuls les administrateurs MFA peuvent corriger ou supprimer les paiements.
-- Une secrétaire peut rejouer un upsert inchangé lors d'une nouvelle sync.
create or replace function public.guard_payment_update() returns trigger
language plpgsql set search_path='' as $$
begin
 if not public.is_admin() and (
   new.id is distinct from old.id or new.invoice_id is distinct from old.invoice_id or
   new.amount is distinct from old.amount or new.date is distinct from old.date or
   new.payment_method is distinct from old.payment_method or new.reference is distinct from old.reference or
   new.user_id is distinct from old.user_id or new.notes is distinct from old.notes or
   new.created_at is distinct from old.created_at or new.updated_at is distinct from old.updated_at or
   new.deleted_at is distinct from old.deleted_at
 ) then
   raise exception 'Seul un administrateur peut corriger ou supprimer un paiement' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function public.guard_payment_update() from public;
drop trigger if exists payments_guard_update on public.payments;
create trigger payments_guard_update before update on public.payments
for each row execute function public.guard_payment_update();

drop policy if exists payments_delete on public.payments;
create policy payments_delete on public.payments for delete to authenticated using(public.is_admin());
