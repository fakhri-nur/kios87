-- =============================================================================
-- Kios87 - POS, Manajemen Stok, dan Katalog Online untuk Warung Rumahan
-- Schema SQL untuk Supabase (PostgreSQL)
-- =============================================================================
-- Catatan:
-- 1. Jalankan script ini di Supabase SQL Editor.
-- 2. Pastikan ekstensi pgcrypto aktif (default aktif di Supabase) untuk gen_random_uuid().
-- 3. Semua tabel diaktifkan Row Level Security (RLS).
--    - Publik (anon) hanya bisa membaca katalog online melalui view `public_catalog_products`
--      dan baris `products` yang memenuhi syarat (is_for_sale, is_available_online, stock_qty > 0).
--    - Gunakan view `public_catalog_products` pada halaman `/` agar harga modal (`avg_cost`)
--      dan jumlah stok eksak (`stock_qty`) tidak pernah terekspos ke publik.
--    - Semua operasi admin (/admin/*) membutuhkan user login Supabase Auth (authenticated).
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. ENUM TYPES
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'product_type') then
    create type public.product_type as enum ('ready', 'raw', 'crafted');
  end if;

  if not exists (select 1 from pg_type where typname = 'transaction_type') then
    create type public.transaction_type as enum ('sale', 'personal_use');
  end if;

  if not exists (select 1 from pg_type where typname = 'transaction_status') then
    create type public.transaction_status as enum ('completed', 'void');
  end if;

  if not exists (select 1 from pg_type where typname = 'payment_method') then
    create type public.payment_method as enum ('cash', 'qris', 'transfer', 'none');
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 2. HELPER TRIGGER UNTUK updated_at
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. TABEL categories
-- -----------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. TABEL products
-- -----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  sku text unique,
  name text not null,
  type public.product_type not null default 'ready',
  description text,
  image_url text,

  -- Satuan terkecil untuk penyimpanan stok (contoh: pcs, butir, gram, ml, porsi)
  base_unit text not null default 'pcs',
  stock_qty numeric(14, 4) not null default 0 check (stock_qty >= 0),
  min_stock_qty numeric(14, 4) not null default 0 check (min_stock_qty >= 0),

  -- Harga modal rata-rata (HPP) & harga jual per base_unit
  avg_cost numeric(14, 2) not null default 0 check (avg_cost >= 0),
  sell_price numeric(14, 2) not null default 0 check (sell_price >= 0),

  -- Khusus produk olahan (crafted): jumlah hasil porsi per 1 batch resep
  recipe_yield_qty numeric(12, 4) not null default 1 check (recipe_yield_qty > 0),

  -- Flag visibilitas penjualan & katalog online
  is_for_sale boolean not null default true,
  is_available_online boolean not null default false,
  is_active boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Produk raw umumnya bahan baku internal; tetap fleksibel namun wajib konsisten bila online
  constraint chk_online_must_be_for_sale check (
    not is_available_online or is_for_sale
  )
);

create index if not exists idx_products_category_id on public.products(category_id);
create index if not exists idx_products_type on public.products(type);
create index if not exists idx_products_catalog_public
  on public.products(is_for_sale, is_available_online, is_active, stock_qty)
  where is_for_sale = true and is_available_online = true and is_active = true and stock_qty > 0;

create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. TABEL unit_conversions (Multi-Satuan / Konversi Kulakan)
-- -----------------------------------------------------------------------------
-- Contoh: Indomie Goreng (base_unit = 'pcs')
--   unit_name = 'dus', conversion_factor = 40  -> 1 dus = 40 pcs
--   unit_name = 'pack', conversion_factor = 5  -> 1 pack = 5 pcs
create table if not exists public.unit_conversions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  unit_name text not null,
  conversion_factor numeric(14, 4) not null check (conversion_factor > 0),
  is_default_purchase boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, unit_name)
);

create index if not exists idx_unit_conversions_product_id on public.unit_conversions(product_id);

create trigger trg_unit_conversions_updated_at
  before update on public.unit_conversions
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. TABEL recipes (Bahan Baku Produk Olahan / Crafted)
-- -----------------------------------------------------------------------------
-- `product_id`: produk olahan (type = 'crafted')
-- `ingredient_product_id`: bahan baku dari tabel `products` (dalam base_unit bahan tersebut)
create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  ingredient_product_id uuid not null references public.products(id) on delete restrict,
  qty_used numeric(14, 4) not null check (qty_used > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, ingredient_product_id),
  constraint chk_recipe_not_self check (product_id <> ingredient_product_id)
);

create index if not exists idx_recipes_product_id on public.recipes(product_id);
create index if not exists idx_recipes_ingredient_id on public.recipes(ingredient_product_id);

create trigger trg_recipes_updated_at
  before update on public.recipes
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. TABEL recipe_overheads (Biaya Overhead Produk Olahan per Batch)
-- -----------------------------------------------------------------------------
-- Contoh: Gas LPG, minyak goreng, plastik kemasan, tusuk sate, bumbu pelengkap.
-- Rumus HPP per porsi:
--   (total harga bahan + total overhead) / products.recipe_yield_qty
create table if not exists public.recipe_overheads (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null,
  cost_amount numeric(14, 2) not null check (cost_amount >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_recipe_overheads_product_id on public.recipe_overheads(product_id);

create trigger trg_recipe_overheads_updated_at
  before update on public.recipe_overheads
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 8. TABEL transactions (Header Transaksi Kasir)
-- -----------------------------------------------------------------------------
-- `sale`: kas masuk = total_revenue, laba kotor = total_revenue - total_cogs
-- `personal_use`: ambil sendiri / prive, kas masuk = 0, nilai dicatat di total_cogs
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  transaction_code text not null unique,
  type public.transaction_type not null default 'sale',
  status public.transaction_status not null default 'completed',
  payment_method public.payment_method not null default 'cash',
  cash_received numeric(14, 2) not null default 0 check (cash_received >= 0),
  total_revenue numeric(14, 2) not null default 0 check (total_revenue >= 0),
  total_cogs numeric(14, 2) not null default 0 check (total_cogs >= 0),
  gross_profit numeric(14, 2) not null default 0,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Pastikan transaksi ambil sendiri (personal_use) tidak pernah menambah omzet
  constraint chk_personal_use_zero_revenue check (
    type <> 'personal_use'
    or (total_revenue = 0 and cash_received = 0 and payment_method = 'none' and gross_profit = 0)
  )
);

create index if not exists idx_transactions_created_at on public.transactions(created_at desc);
create index if not exists idx_transactions_type on public.transactions(type);
create index if not exists idx_transactions_status on public.transactions(status);

create trigger trg_transactions_updated_at
  before update on public.transactions
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 9. TABEL transaction_items (Detail Item Transaksi)
-- -----------------------------------------------------------------------------
create table if not exists public.transaction_items (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,

  -- Snapshot agar histori transaksi tetap akurat meski harga/nama produk berubah
  product_name_snapshot text not null,
  product_type_snapshot public.product_type not null,
  base_unit_snapshot text not null,

  qty numeric(14, 4) not null check (qty > 0),
  unit_price numeric(14, 2) not null default 0 check (unit_price >= 0),
  unit_cost_snapshot numeric(14, 2) not null default 0 check (unit_cost_snapshot >= 0),

  subtotal_revenue numeric(14, 2) not null default 0 check (subtotal_revenue >= 0),
  subtotal_cogs numeric(14, 2) not null default 0 check (subtotal_cogs >= 0),
  subtotal_profit numeric(14, 2) not null default 0,

  created_at timestamptz not null default now()
);

create index if not exists idx_transaction_items_tx_id on public.transaction_items(transaction_id);
create index if not exists idx_transaction_items_product_id on public.transaction_items(product_id);

-- -----------------------------------------------------------------------------
-- 10. VIEW AMAN UNTUK KATALOG PUBLIK (/)
-- -----------------------------------------------------------------------------
-- Hanya menampilkan produk yang aktif, dijual, tersedia online, dan stok > 0.
-- SENGAJA tidak menyertakan `avg_cost` (HPP) dan angka `stock_qty` eksak.
create or replace view public.public_catalog_products
with (security_invoker = false)
as
select
  p.id,
  p.category_id,
  c.name as category_name,
  c.slug as category_slug,
  p.sku,
  p.name,
  p.type,
  p.description,
  p.image_url,
  p.base_unit,
  p.sell_price,
  case
    when p.min_stock_qty > 0 and p.stock_qty <= p.min_stock_qty then 'sisa_sedikit'
    else 'tersedia'
  end as availability_status,
  p.updated_at
from public.products p
left join public.categories c on c.id = p.category_id
where p.is_for_sale = true
  and p.is_available_online = true
  and p.is_active = true
  and p.stock_qty > 0;

grant select on public.public_catalog_products to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 11. ROW LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.unit_conversions enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_overheads enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_items enable row level security;

-- categories: publik hanya baca kategori aktif; authenticated kelola penuh
create policy "categories_public_select"
  on public.categories
  for select
  to anon
  using (is_active = true);

create policy "categories_authenticated_all"
  on public.categories
  for all
  to authenticated
  using (true)
  with check (true);

-- products: publik hanya boleh SELECT produk yang dijual online dan stok > 0
-- Catatan keamanan: halaman katalog publik `/` tetap wajib membaca dari
-- view `public_catalog_products` agar `avg_cost` dan `stock_qty` eksak tersembunyi.
create policy "products_public_select_online"
  on public.products
  for select
  to anon
  using (
    is_for_sale = true
    and is_available_online = true
    and is_active = true
    and stock_qty > 0
  );

create policy "products_authenticated_all"
  on public.products
  for all
  to authenticated
  using (true)
  with check (true);

-- unit_conversions: hanya admin login (authenticated)
create policy "unit_conversions_authenticated_all"
  on public.unit_conversions
  for all
  to authenticated
  using (true)
  with check (true);

-- recipes: hanya admin login (authenticated)
create policy "recipes_authenticated_all"
  on public.recipes
  for all
  to authenticated
  using (true)
  with check (true);

-- recipe_overheads: hanya admin login (authenticated)
create policy "recipe_overheads_authenticated_all"
  on public.recipe_overheads
  for all
  to authenticated
  using (true)
  with check (true);

-- transactions: hanya admin login (authenticated)
create policy "transactions_authenticated_all"
  on public.transactions
  for all
  to authenticated
  using (true)
  with check (true);

-- transaction_items: hanya admin login (authenticated)
create policy "transaction_items_authenticated_all"
  on public.transaction_items
  for all
  to authenticated
  using (true)
  with check (true);
