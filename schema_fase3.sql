-- =============================================================================
-- Kios87 - Fase 3 Migration SQL (Additive)
-- Menambahkan:
--   1. Kolom `last_buy_price` opsional pada `unit_conversions`
--   2. Tabel `restock_logs` untuk riwayat kulakan multi-satuan
--   3. RPC atomik `process_restock` (update stok + HPP rata-rata + log)
--   4. RPC atomik `process_pos_transaction` (mode sale & personal_use + potong stok)
--   5. RPC atomik `void_pos_transaction` (batalkan transaksi + kembalikan stok)
-- =============================================================================
-- Jalankan file ini di Supabase SQL Editor SETELAH `schema.sql`.

-- 1. Tambah kolom last_buy_price pada unit_conversions (bila belum ada)
alter table public.unit_conversions
  add column if not exists last_buy_price numeric(14, 2)
  check (last_buy_price is null or last_buy_price >= 0);

-- 2. Tabel restock_logs
create table if not exists public.restock_logs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  unit_conversion_id uuid references public.unit_conversions(id) on delete set null,
  unit_name text not null,
  purchase_qty numeric(14, 4) not null check (purchase_qty > 0),
  conversion_factor numeric(14, 4) not null check (conversion_factor > 0),
  added_base_qty numeric(14, 4) not null check (added_base_qty > 0),
  purchase_total_price numeric(14, 2) not null check (purchase_total_price >= 0),
  incoming_unit_cost numeric(14, 2) not null check (incoming_unit_cost >= 0),
  old_stock_qty numeric(14, 4) not null,
  new_stock_qty numeric(14, 4) not null,
  old_avg_cost numeric(14, 2) not null,
  new_avg_cost numeric(14, 2) not null,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_restock_logs_created_at
  on public.restock_logs(created_at desc);
create index if not exists idx_restock_logs_product_id
  on public.restock_logs(product_id);

alter table public.restock_logs enable row level security;

drop policy if exists "restock_logs_authenticated_all" on public.restock_logs;
create policy "restock_logs_authenticated_all"
  on public.restock_logs
  for all
  to authenticated
  using (true)
  with check (true);

-- 3. RPC Atomik: Kulakan Multi-Satuan + HPP Rata-Rata (Average Cost)
create or replace function public.process_restock(
  p_product_id uuid,
  p_unit_conversion_id uuid default null,
  p_unit_name text default 'pcs',
  p_purchase_qty numeric default 0,
  p_conversion_factor numeric default 1,
  p_purchase_total_price numeric default 0,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_product public.products%rowtype;
  v_added_base_qty numeric(14, 4);
  v_incoming_unit_cost numeric(14, 2);
  v_old_stock numeric(14, 4);
  v_new_stock numeric(14, 4);
  v_old_avg_cost numeric(14, 2);
  v_effective_old_stock numeric(14, 4);
  v_new_avg_cost numeric(14, 2);
  v_log public.restock_logs%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Akses ditolak: Anda harus login terlebih dahulu.';
  end if;

  if p_purchase_qty is null or p_purchase_qty <= 0 then
    raise exception 'Jumlah kulakan harus lebih besar dari 0.';
  end if;
  if p_conversion_factor is null or p_conversion_factor <= 0 then
    raise exception 'Faktor konversi satuan harus lebih besar dari 0.';
  end if;
  if p_purchase_total_price is null or p_purchase_total_price < 0 then
    raise exception 'Total harga kulakan tidak boleh negatif.';
  end if;

  -- Lock baris produk agar kalkulasi stok & HPP atomik
  select * into v_product
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'Produk tidak ditemukan.';
  end if;

  v_old_stock := v_product.stock_qty;
  v_old_avg_cost := v_product.avg_cost;
  v_added_base_qty := round(p_purchase_qty * p_conversion_factor, 4);
  v_incoming_unit_cost := round(p_purchase_total_price / v_added_base_qty, 2);
  v_new_stock := round(v_old_stock + v_added_base_qty, 4);

  v_effective_old_stock := greatest(0, v_old_stock);
  if v_effective_old_stock <= 0 then
    v_new_avg_cost := v_incoming_unit_cost;
  else
    v_new_avg_cost := round(
      ((v_effective_old_stock * v_old_avg_cost) + p_purchase_total_price)
      / (v_effective_old_stock + v_added_base_qty),
      2
    );
  end if;

  update public.products
  set
    stock_qty = v_new_stock,
    avg_cost = v_new_avg_cost
  where id = p_product_id;

  if p_unit_conversion_id is not null then
    update public.unit_conversions
    set last_buy_price = round(p_purchase_total_price / p_purchase_qty, 2)
    where id = p_unit_conversion_id
      and product_id = p_product_id;
  end if;

  insert into public.restock_logs (
    product_id,
    unit_conversion_id,
    unit_name,
    purchase_qty,
    conversion_factor,
    added_base_qty,
    purchase_total_price,
    incoming_unit_cost,
    old_stock_qty,
    new_stock_qty,
    old_avg_cost,
    new_avg_cost,
    notes,
    created_by
  ) values (
    p_product_id,
    p_unit_conversion_id,
    coalesce(nullif(trim(p_unit_name), ''), v_product.base_unit),
    round(p_purchase_qty, 4),
    round(p_conversion_factor, 4),
    v_added_base_qty,
    round(p_purchase_total_price, 2),
    v_incoming_unit_cost,
    v_old_stock,
    v_new_stock,
    v_old_avg_cost,
    v_new_avg_cost,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_user_id
  )
  returning * into v_log;

  return to_jsonb(v_log);
end;
$$;

-- 4. RPC Atomik: Transaksi Kasir POS (sale & personal_use)
-- Format p_items: [{"product_id": "uuid", "qty": 2}, ...]
create or replace function public.process_pos_transaction(
  p_type public.transaction_type,
  p_payment_method public.payment_method,
  p_cash_received numeric default 0,
  p_notes text default null,
  p_items jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tx_id uuid;
  v_tx_code text;
  v_item record;
  v_product public.products%rowtype;
  v_qty numeric(14, 4);
  v_unit_price numeric(14, 2);
  v_subtotal_revenue numeric(14, 2);
  v_subtotal_cogs numeric(14, 2);
  v_subtotal_profit numeric(14, 2);
  v_total_revenue numeric(14, 2) := 0;
  v_total_cogs numeric(14, 2) := 0;
  v_gross_profit numeric(14, 2) := 0;
  v_payment_method public.payment_method;
  v_cash_received numeric(14, 2);
  v_tx public.transactions%rowtype;
  v_item_count integer := 0;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Akses ditolak: Anda harus login terlebih dahulu.';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang transaksi tidak boleh kosong.';
  end if;

  if p_type = 'personal_use' then
    v_payment_method := 'none';
    v_cash_received := 0;
  else
    if p_payment_method = 'none' then
      v_payment_method := 'cash';
    else
      v_payment_method := p_payment_method;
    end if;
    v_cash_received := round(greatest(0, coalesce(p_cash_received, 0)), 2);
  end if;

  v_tx_code := 'K87-' || to_char(now() at time zone 'Asia/Jakarta', 'YYYYMMDD')
    || '-' || upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 6));

  insert into public.transactions (
    transaction_code,
    type,
    status,
    payment_method,
    cash_received,
    total_revenue,
    total_cogs,
    gross_profit,
    notes,
    created_by
  ) values (
    v_tx_code,
    p_type,
    'completed',
    v_payment_method,
    0,
    0,
    0,
    0,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_user_id
  )
  returning id into v_tx_id;

  -- Agregasi item duplikat & lock berurutan berdasarkan product_id (cegah deadlock)
  for v_item in
    select
      (elem->>'product_id')::uuid as product_id,
      sum((elem->>'qty')::numeric) as total_qty
    from jsonb_array_elements(p_items) as elem
    group by (elem->>'product_id')::uuid
    order by (elem->>'product_id')::uuid
  loop
    v_qty := round(v_item.total_qty, 4);
    if v_qty <= 0 then
      raise exception 'Kuantitas item harus lebih besar dari 0.';
    end if;

    select * into v_product
    from public.products
    where id = v_item.product_id
    for update;

    if not found then
      raise exception 'Salah satu produk di keranjang tidak ditemukan.';
    end if;

    if v_product.stock_qty < v_qty then
      raise exception 'Stok "%" tidak cukup (tersisa % %, dibutuhkan % %).',
        v_product.name,
        v_product.stock_qty,
        v_product.base_unit,
        v_qty,
        v_product.base_unit;
    end if;

    v_subtotal_cogs := round(v_product.avg_cost * v_qty, 2);

    if p_type = 'personal_use' then
      v_unit_price := 0;
      v_subtotal_revenue := 0;
      v_subtotal_profit := 0;
    else
      v_unit_price := round(v_product.sell_price, 2);
      v_subtotal_revenue := round(v_unit_price * v_qty, 2);
      v_subtotal_profit := round(v_subtotal_revenue - v_subtotal_cogs, 2);
    end if;

    update public.products
    set stock_qty = round(stock_qty - v_qty, 4)
    where id = v_product.id;

    insert into public.transaction_items (
      transaction_id,
      product_id,
      product_name_snapshot,
      product_type_snapshot,
      base_unit_snapshot,
      qty,
      unit_price,
      unit_cost_snapshot,
      subtotal_revenue,
      subtotal_cogs,
      subtotal_profit
    ) values (
      v_tx_id,
      v_product.id,
      v_product.name,
      v_product.type,
      v_product.base_unit,
      v_qty,
      v_unit_price,
      v_product.avg_cost,
      v_subtotal_revenue,
      v_subtotal_cogs,
      v_subtotal_profit
    );

    v_total_revenue := round(v_total_revenue + v_subtotal_revenue, 2);
    v_total_cogs := round(v_total_cogs + v_subtotal_cogs, 2);
    v_gross_profit := round(v_gross_profit + v_subtotal_profit, 2);
    v_item_count := v_item_count + 1;
  end loop;

  if p_type = 'sale' and v_payment_method = 'cash' and v_cash_received < v_total_revenue then
    raise exception 'Uang tunai diterima (%) kurang dari total belanja (%).',
      v_cash_received, v_total_revenue;
  end if;

  if p_type = 'personal_use' then
    v_total_revenue := 0;
    v_gross_profit := 0;
    v_cash_received := 0;
  elsif v_payment_method <> 'cash' and v_cash_received = 0 then
    v_cash_received := v_total_revenue;
  end if;

  update public.transactions
  set
    cash_received = v_cash_received,
    total_revenue = v_total_revenue,
    total_cogs = v_total_cogs,
    gross_profit = v_gross_profit
  where id = v_tx_id
  returning * into v_tx;

  return to_jsonb(v_tx);
end;
$$;

-- 5. RPC Atomik: Void / Batalkan Transaksi + Kembalikan Stok
create or replace function public.void_pos_transaction(
  p_transaction_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tx public.transactions%rowtype;
  v_item record;
  v_new_notes text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Akses ditolak: Anda harus login terlebih dahulu.';
  end if;

  select * into v_tx
  from public.transactions
  where id = p_transaction_id
  for update;

  if not found then
    raise exception 'Transaksi tidak ditemukan.';
  end if;

  if v_tx.status = 'void' then
    raise exception 'Transaksi ini sudah dibatalkan (void) sebelumnya.';
  end if;

  -- Kembalikan stok setiap item secara atomik
  for v_item in
    select product_id, qty
    from public.transaction_items
    where transaction_id = p_transaction_id
    order by product_id
  loop
    update public.products
    set stock_qty = round(stock_qty + v_item.qty, 4)
    where id = v_item.product_id;
  end loop;

  v_new_notes := trim(concat_ws(
    ' | ',
    nullif(trim(coalesce(v_tx.notes, '')), ''),
    case
      when nullif(trim(coalesce(p_reason, '')), '') is not null
        then 'VOID: ' || trim(p_reason)
      else 'VOID'
    end
  ));

  update public.transactions
  set
    status = 'void',
    notes = nullif(v_new_notes, '')
  where id = p_transaction_id
  returning * into v_tx;

  return to_jsonb(v_tx);
end;
$$;

-- Hak eksekusi hanya untuk user authenticated
revoke all on function public.process_restock(uuid, uuid, text, numeric, numeric, numeric, text) from public, anon;
revoke all on function public.process_pos_transaction(public.transaction_type, public.payment_method, numeric, text, jsonb) from public, anon;
revoke all on function public.void_pos_transaction(uuid, text) from public, anon;

grant execute on function public.process_restock(uuid, uuid, text, numeric, numeric, numeric, text) to authenticated;
grant execute on function public.process_pos_transaction(public.transaction_type, public.payment_method, numeric, text, jsonb) to authenticated;
grant execute on function public.void_pos_transaction(uuid, text) to authenticated;
