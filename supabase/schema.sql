-- =====================================================================
-- Legra Liquidations — base de datos (Supabase)
-- Pegar completo en: Supabase > SQL Editor > New query > Run
-- =====================================================================

-- 1) Administradores del panel (por correo)
create table if not exists public.admins (
  email text primary key
);

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.admins a where lower(a.email) = lower(auth.jwt() ->> 'email'));
$$;

-- 2) Productos
create table if not exists public.products (
  id          text primary key,
  title       text not null,
  category    text,
  kind        text default 'pallet',          -- pallet | tote | box | item | truckload
  condition   text default '',
  price       numeric,                         -- null = "Ask for price"
  price_from  boolean default false,           -- muestra "Starting at"
  msrp        numeric,
  units_label text default '',
  quantity    integer,                         -- null = no se muestra
  status      text default 'available' check (status in ('available','reserved','sold','hidden')),
  hot         boolean default false,
  featured    boolean default false,
  description text default '',
  manifest    jsonb default '[]'::jsonb,
  images      text[] default '{}',
  sort        integer default 50,
  manifest_file      text,
  manifest_file_name text,
  pay_link    text,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

-- 3) Ajustes de la tienda (una sola fila, id = 1)
create table if not exists public.settings (
  id   integer primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb
);

-- 4) Pedidos (los crea la tienda cuando el cliente envía su carrito)
create table if not exists public.orders (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz default now(),
  customer_name text,
  phone         text,
  fulfillment   text,
  zip           text,
  note          text,
  items         jsonb default '[]'::jsonb,
  subtotal      numeric,
  status        text default 'new' check (status in ('new','awaiting','paid','done','cancelled'))
);

-- 5) Seguridad (RLS)
alter table public.admins   enable row level security;
alter table public.products enable row level security;
alter table public.settings enable row level security;
alter table public.orders   enable row level security;

drop policy if exists "admins: solo admins leen" on public.admins;
create policy "admins: solo admins leen" on public.admins for select using (public.is_admin());

drop policy if exists "products: publico lee visibles" on public.products;
create policy "products: publico lee visibles" on public.products for select using (status <> 'hidden' or public.is_admin());
drop policy if exists "products: admin escribe" on public.products;
create policy "products: admin escribe" on public.products for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "settings: publico lee" on public.settings;
create policy "settings: publico lee" on public.settings for select using (true);
drop policy if exists "settings: admin escribe" on public.settings;
create policy "settings: admin escribe" on public.settings for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "orders: cualquiera crea pedido nuevo" on public.orders;
create policy "orders: cualquiera crea pedido nuevo" on public.orders for insert with check (status = 'new');
drop policy if exists "orders: admin lee" on public.orders;
create policy "orders: admin lee" on public.orders for select using (public.is_admin());
drop policy if exists "orders: admin actualiza" on public.orders;
create policy "orders: admin actualiza" on public.orders for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "orders: admin borra" on public.orders;
create policy "orders: admin borra" on public.orders for delete using (public.is_admin());

-- 6) Fotos de productos (Storage)
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "fotos: admin sube" on storage.objects;
create policy "fotos: admin sube" on storage.objects for insert with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "fotos: admin cambia" on storage.objects;
create policy "fotos: admin cambia" on storage.objects for update using (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "fotos: admin borra" on storage.objects;
create policy "fotos: admin borra" on storage.objects for delete using (bucket_id = 'product-images' and public.is_admin());

-- 6b) Manifiestos (Excel/CSV/PDF)
insert into storage.buckets (id, name, public)
values ('manifests', 'manifests', true)
on conflict (id) do nothing;

drop policy if exists "manifiestos: admin sube" on storage.objects;
create policy "manifiestos: admin sube" on storage.objects for insert with check (bucket_id = 'manifests' and public.is_admin());
drop policy if exists "manifiestos: admin borra" on storage.objects;
create policy "manifiestos: admin borra" on storage.objects for delete using (bucket_id = 'manifests' and public.is_admin());

-- 7) Quién puede entrar al panel (cambia/agrega correos)
insert into public.admins (email) values ('dylanslack12.ro@gmail.com') on conflict do nothing;
-- insert into public.admins (email) values ('correo-del-cliente@gmail.com') on conflict do nothing;

-- 9) Analítica: visitas, vistas de producto, carrito, pedidos y contactos.
--    Cualquiera puede registrar un evento (solo insertar); solo el admin los lee.
create table if not exists public.events (
  id          bigint generated always as identity primary key,
  type        text not null check (type in ('visit','view','cart','order','contact')),
  product_id  text,
  value       numeric,
  source      text check (source is null or length(source) <= 20),
  device      text check (device is null or device in ('mobile','desktop')),
  session_id  text check (session_id is null or length(session_id) <= 20),
  created_at  timestamptz not null default now()
);
create index if not exists events_created_idx on public.events (created_at);
alter table public.events enable row level security;

drop policy if exists "eventos: cualquiera registra" on public.events;
create policy "eventos: cualquiera registra" on public.events for insert to anon, authenticated
  with check (created_at > now() - interval '5 minutes' and created_at < now() + interval '5 minutes');
drop policy if exists "eventos: admin lee" on public.events;
create policy "eventos: admin lee" on public.events for select using (public.is_admin());
drop policy if exists "eventos: admin borra" on public.events;
create policy "eventos: admin borra" on public.events for delete using (public.is_admin());

-- 10) Pagos en línea con Stripe
--     Las Edge Functions "checkout" y "stripe-webhook" usan la llave service_role
--     (saltan RLS); el público nunca escribe estas columnas.
alter table public.orders add column if not exists payment           text default 'whatsapp'; -- whatsapp | card
alter table public.orders add column if not exists email             text;
alter table public.orders add column if not exists stripe_session_id text unique;
alter table public.orders add column if not exists amount_paid       numeric;
alter table public.orders add column if not exists paid_at           timestamptz;
alter table public.orders add column if not exists reserved_ids      text[] default '{}';
alter table public.products add column if not exists reserved_until  timestamptz;

-- Libera reservas vencidas (por si un webhook de "expired" no llega).
create or replace function public.release_expired_holds()
returns void language sql security definer set search_path = public as $$
  update public.products set status = 'available', reserved_until = null
  where status = 'reserved' and reserved_until is not null and reserved_until < now();
$$;
revoke all on function public.release_expired_holds() from public, anon, authenticated;
