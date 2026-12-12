-- Ticket 81 : la signature et le cachet ne sont accessibles qu'au serveur.
-- Aucun rôle authentifié, admin ou superadmin compris, ne doit pouvoir lire
-- (ni modifier) ces fichiers : seul service_role, qui contourne la RLS, y
-- accède via l'Edge Function generate-signed-pdf (et send-invoice-email).
drop policy if exists "company_assets_maintain" on storage.objects;
drop policy if exists "company_assets_select_admin" on storage.objects;
drop policy if exists "company_assets_insert_superadmin" on storage.objects;
drop policy if exists "company_assets_update_superadmin" on storage.objects;
drop policy if exists "company_assets_delete_superadmin" on storage.objects;

-- Contrôle : aucune policy company_assets_* ne doit rester.
-- select * from pg_policies
-- where schemaname = 'storage' and tablename = 'objects';
