begin;

alter table public.clients add column if not exists whatsapp_phone text;

commit;
