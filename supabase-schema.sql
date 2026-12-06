-- Factura RCA — schéma Supabase
-- À exécuter dans le SQL Editor du projet (Dashboard → SQL Editor → New query).
-- Les identifiants viennent de l'application (uuid générés hors ligne).

create table if not exists public.clients (
  id text primary key,
  name text not null,
  phone text,
  email text,
  address text,
  nif text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  sync_status text not null default 'synced'
);

create table if not exists public.products (
  id text primary key,
  name text not null,
  description text,
  unit_price numeric(14, 2) not null default 0,
  unit text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  sync_status text not null default 'synced'
);

create table if not exists public.invoices (
  id text primary key,
  number text not null,
  -- 'proforma' ou 'invoice' (facture définitive)
  document_type text not null default 'invoice',
  -- 'registered' (carnet client) ou 'walkin' (client de passage)
  client_type text not null default 'registered',
  -- Nullable : un client de passage n'a pas de fiche client.
  client_id text,
  client_snapshot jsonb not null,
  walkin_client jsonb,
  object_label text,
  reference text,
  date date not null,
  due_date date,
  lines jsonb not null default '[]'::jsonb,
  subtotal numeric(14, 2) not null default 0,
  discount numeric(14, 2) not null default 0,
  vat_rate numeric(6, 2) not null default 0,
  vat_amount numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  status text not null default 'draft',
  notes text,
  payment_method text,
  payment_details text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  sync_status text not null default 'synced'
);

-- Suppression douce : la colonne est nullable, `null` = élément actif.
-- Ces ALTER rendent le script rejouable sur une base déjà créée.
alter table public.clients add column if not exists deleted_at timestamptz;
alter table public.products add column if not exists deleted_at timestamptz;
alter table public.invoices add column if not exists deleted_at timestamptz;

-- Modèle GCFI (v3 locale) : colonnes ajoutées aux bases déjà en place.
alter table public.invoices
  add column if not exists document_type text not null default 'invoice',
  add column if not exists client_type text not null default 'registered',
  add column if not exists walkin_client jsonb,
  add column if not exists object_label text,
  add column if not exists reference text,
  add column if not exists payment_method text,
  add column if not exists payment_details text;

-- Un client de passage n'a pas d'identifiant client.
alter table public.invoices alter column client_id drop not null;

create index if not exists invoices_client_id_idx on public.invoices (client_id);
create index if not exists invoices_number_idx on public.invoices (number);
create index if not exists invoices_date_idx on public.invoices (date);
create index if not exists invoices_status_idx on public.invoices (status);

-- Row Level Security : tout utilisateur authentifié peut lire et écrire.
alter table public.clients enable row level security;
alter table public.products enable row level security;
alter table public.invoices enable row level security;

drop policy if exists "clients_authenticated_all" on public.clients;
create policy "clients_authenticated_all" on public.clients
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "products_authenticated_all" on public.products;
create policy "products_authenticated_all" on public.products
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "invoices_authenticated_all" on public.invoices;
create policy "invoices_authenticated_all" on public.invoices
  for all
  to authenticated
  using (true)
  with check (true);

-- Privilèges de table : RLS filtre les lignes, les GRANT autorisent l'accès.
-- Les deux sont nécessaires ; sans GRANT, PostgREST répond 42501
-- « permission denied for table ... » même avec une policy `using (true)`.
-- `anon` ne reçoit rien : l'application n'accède aux données qu'authentifiée.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select, insert, update, delete on public.invoices to authenticated;
