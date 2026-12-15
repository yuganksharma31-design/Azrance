-- AZRANCE Atomic Inventory RPC Functions, Reservation Expiry & Row-Level Security
-- Prevents negative stock, race conditions, and unauthorized access.

-- Helper: check if current Supabase Auth user is an active admin
create or replace function public.is_azrance_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users au
    where au.is_active = true
      and (
        au.auth_user_id = auth.uid()
        or lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      )
  );
$$;

-- Helper: current customer id for logged-in Supabase Auth user
create or replace function public.current_customer_id()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select c.id
  from public.customers c
  where c.auth_user_id = auth.uid()
     or lower(c.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1;
$$;

-- 1. Atomic Reserve Inventory (FOR UPDATE row lock)
create or replace function public.azrance_reserve_inventory(
  p_variant_id integer,
  p_qty integer,
  p_reference_id text,
  p_actor text default 'checkout'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.inventory%rowtype;
  v_avail integer;
begin
  if p_qty <= 0 then
    raise exception 'Quantity must be positive';
  end if;

  select * into v_inv
  from public.inventory
  where variant_id = p_variant_id
  for update;

  if not found then
    raise exception 'Inventory record not found for variant %', p_variant_id;
  end if;

  v_avail := greatest(0, v_inv.quantity_on_hand - v_inv.quantity_reserved);
  if not v_inv.allow_backorder and v_avail < p_qty then
    raise exception 'Insufficient stock for variant % (available=%, requested=%)', p_variant_id, v_avail, p_qty;
  end if;

  update public.inventory
  set quantity_reserved = quantity_reserved + p_qty,
      updated_at = now()
  where id = v_inv.id
  returning * into v_inv;

  v_avail := greatest(0, v_inv.quantity_on_hand - v_inv.quantity_reserved);

  insert into public.inventory_movements (
    inventory_id, warehouse_id, movement_type, quantity_delta, balance_after,
    reference_type, reference_id, note, created_by
  ) values (
    v_inv.id, v_inv.warehouse_id, 'reserve', -p_qty, v_avail,
    'order', p_reference_id, format('Reserved %s units for %s', p_qty, p_reference_id), p_actor
  );

  return jsonb_build_object(
    'variant_id', v_inv.variant_id,
    'quantity_on_hand', v_inv.quantity_on_hand,
    'quantity_reserved', v_inv.quantity_reserved,
    'available', v_avail
  );
end;
$$;

-- 2. Atomic Deduct Inventory (upon COD confirmation or Razorpay capture)
create or replace function public.azrance_deduct_inventory(
  p_variant_id integer,
  p_qty integer,
  p_was_reserved boolean,
  p_reference_id text,
  p_actor text default 'payment_confirmation'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.inventory%rowtype;
  v_release integer;
begin
  if p_qty <= 0 then
    raise exception 'Quantity must be positive';
  end if;

  select * into v_inv
  from public.inventory
  where variant_id = p_variant_id
  for update;

  if not found then
    raise exception 'Inventory record not found for variant %', p_variant_id;
  end if;

  if not v_inv.allow_backorder and v_inv.quantity_on_hand < p_qty then
    raise exception 'Insufficient on-hand stock for variant %', p_variant_id;
  end if;

  v_release := case when p_was_reserved then least(v_inv.quantity_reserved, p_qty) else 0 end;

  update public.inventory
  set quantity_reserved = greatest(0, quantity_reserved - v_release),
      quantity_on_hand = greatest(0, quantity_on_hand - p_qty),
      quantity_committed = quantity_committed + p_qty,
      updated_at = now()
  where id = v_inv.id
  returning * into v_inv;

  insert into public.inventory_movements (
    inventory_id, warehouse_id, movement_type, quantity_delta, balance_after,
    reference_type, reference_id, note, created_by
  ) values (
    v_inv.id, v_inv.warehouse_id, 'deduct', -p_qty, v_inv.quantity_on_hand,
    'order', p_reference_id, format('Deducted %s units for order %s', p_qty, p_reference_id), p_actor
  );

  return jsonb_build_object(
    'variant_id', v_inv.variant_id,
    'quantity_on_hand', v_inv.quantity_on_hand,
    'quantity_reserved', v_inv.quantity_reserved,
    'available', greatest(0, v_inv.quantity_on_hand - v_inv.quantity_reserved)
  );
end;
$$;

-- 3. Atomic Release Reservation (payment failed / cancelled / expired)
create or replace function public.azrance_release_inventory(
  p_variant_id integer,
  p_qty integer,
  p_reference_id text,
  p_actor text default 'order_release'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.inventory%rowtype;
  v_release integer;
  v_avail integer;
begin
  select * into v_inv
  from public.inventory
  where variant_id = p_variant_id
  for update;

  if not found then
    raise exception 'Inventory record not found for variant %', p_variant_id;
  end if;

  v_release := least(v_inv.quantity_reserved, greatest(0, p_qty));

  update public.inventory
  set quantity_reserved = greatest(0, quantity_reserved - v_release),
      updated_at = now()
  where id = v_inv.id
  returning * into v_inv;

  v_avail := greatest(0, v_inv.quantity_on_hand - v_inv.quantity_reserved);

  insert into public.inventory_movements (
    inventory_id, warehouse_id, movement_type, quantity_delta, balance_after,
    reference_type, reference_id, note, created_by
  ) values (
    v_inv.id, v_inv.warehouse_id, 'release', v_release, v_avail,
    'order', p_reference_id, format('Released %s reserved units for %s', v_release, p_reference_id), p_actor
  );

  return jsonb_build_object(
    'variant_id', v_inv.variant_id,
    'quantity_on_hand', v_inv.quantity_on_hand,
    'quantity_reserved', v_inv.quantity_reserved,
    'available', v_avail
  );
end;
$$;

-- 4. Atomic Restore Stock (order cancelled after deduction or return restocked)
create or replace function public.azrance_restore_inventory(
  p_variant_id integer,
  p_qty integer,
  p_reference_id text,
  p_reason text default 'Order cancelled',
  p_actor text default 'system'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.inventory%rowtype;
begin
  if p_qty <= 0 then
    raise exception 'Quantity must be positive';
  end if;

  select * into v_inv
  from public.inventory
  where variant_id = p_variant_id
  for update;

  if not found then
    raise exception 'Inventory record not found for variant %', p_variant_id;
  end if;

  update public.inventory
  set quantity_on_hand = quantity_on_hand + p_qty,
      quantity_committed = greatest(0, quantity_committed - p_qty),
      updated_at = now()
  where id = v_inv.id
  returning * into v_inv;

  insert into public.inventory_movements (
    inventory_id, warehouse_id, movement_type, quantity_delta, balance_after,
    reference_type, reference_id, note, created_by
  ) values (
    v_inv.id, v_inv.warehouse_id, 'restore', p_qty, v_inv.quantity_on_hand,
    'order', p_reference_id, format('%s (%s)', p_reason, p_reference_id), p_actor
  );

  return jsonb_build_object(
    'variant_id', v_inv.variant_id,
    'quantity_on_hand', v_inv.quantity_on_hand,
    'quantity_reserved', v_inv.quantity_reserved,
    'available', greatest(0, v_inv.quantity_on_hand - v_inv.quantity_reserved)
  );
end;
$$;

-- 5. Atomic Manual Admin Stock Adjustment
create or replace function public.azrance_adjust_inventory(
  p_variant_id integer,
  p_delta integer,
  p_note text,
  p_actor text,
  p_low_stock_threshold integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.inventory%rowtype;
  v_new_qty integer;
begin
  select * into v_inv
  from public.inventory
  where variant_id = p_variant_id
  for update;

  if not found then
    raise exception 'Inventory record not found for variant %', p_variant_id;
  end if;

  v_new_qty := v_inv.quantity_on_hand + p_delta;
  if v_new_qty < v_inv.quantity_reserved then
    raise exception 'Cannot reduce on-hand stock below currently reserved quantity (%)', v_inv.quantity_reserved;
  end if;

  update public.inventory
  set quantity_on_hand = v_new_qty,
      low_stock_threshold = coalesce(p_low_stock_threshold, low_stock_threshold),
      updated_at = now()
  where id = v_inv.id
  returning * into v_inv;

  insert into public.inventory_movements (
    inventory_id, warehouse_id, movement_type, quantity_delta, balance_after,
    reference_type, reference_id, note, created_by
  ) values (
    v_inv.id, v_inv.warehouse_id, 'manual_adjustment', p_delta, v_inv.quantity_on_hand,
    'admin', p_actor, coalesce(nullif(p_note, ''), 'Manual admin adjustment'), p_actor
  );

  return jsonb_build_object(
    'variant_id', v_inv.variant_id,
    'quantity_on_hand', v_inv.quantity_on_hand,
    'quantity_reserved', v_inv.quantity_reserved,
    'low_stock_threshold', v_inv.low_stock_threshold,
    'available', greatest(0, v_inv.quantity_on_hand - v_inv.quantity_reserved)
  );
end;
$$;

-- 6. Atomic Reservation Expiry & Recovery
create or replace function public.azrance_expire_reservations(p_expiry_minutes integer default 30)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_count integer := 0;
begin
  for v_order in
    select id, order_number, order_status, payment_status, shipping_status
    from public.orders
    where stock_reserved = true
      and stock_deducted = false
      and payment_status in ('pending', 'failed', 'created')
      and order_status in ('Pending Payment', 'Payment Failed')
      and coalesce(reserved_until, created_at + make_interval(mins => p_expiry_minutes)) < now()
    for update skip locked
  loop
    for v_item in
      select variant_id, quantity
      from public.order_items
      where order_id = v_order.id and variant_id is not null
    loop
      perform public.azrance_release_inventory(
        v_item.variant_id,
        v_item.quantity,
        v_order.order_number,
        'reservation_expiry'
      );
    end loop;

    update public.orders
    set stock_reserved = false,
        order_status = case when order_status = 'Pending Payment' then 'Cancelled' else order_status end,
        payment_status = case when payment_status = 'pending' then 'expired' else payment_status end,
        cancelled_at = case when order_status = 'Pending Payment' then now() else cancelled_at end,
        updated_at = now()
    where id = v_order.id;

    insert into public.order_status_history (
      order_id, order_status, payment_status, shipping_status, note, actor
    ) values (
      v_order.id,
      case when v_order.order_status = 'Pending Payment' then 'Cancelled' else v_order.order_status end,
      case when v_order.payment_status = 'pending' then 'expired' else v_order.payment_status end,
      v_order.shipping_status,
      'Inventory reservation expired automatically due to incomplete payment.',
      'system:reservation_expiry'
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- 7. Atomic Coupon Usage Increment
create or replace function public.azrance_increment_coupon_usage(p_code text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated integer;
begin
  update public.coupons
  set times_used = times_used + 1,
      updated_at = now()
  where code = upper(trim(p_code))
    and is_active = true
    and (usage_limit is null or times_used < usage_limit);
  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

-- Restrict execution of sensitive inventory RPCs to service_role only
revoke all on function public.azrance_reserve_inventory(integer, integer, text, text) from public, anon, authenticated;
revoke all on function public.azrance_deduct_inventory(integer, integer, boolean, text, text) from public, anon, authenticated;
revoke all on function public.azrance_release_inventory(integer, integer, text, text) from public, anon, authenticated;
revoke all on function public.azrance_restore_inventory(integer, integer, text, text, text) from public, anon, authenticated;
revoke all on function public.azrance_adjust_inventory(integer, integer, text, text, integer) from public, anon, authenticated;
revoke all on function public.azrance_expire_reservations(integer) from public, anon, authenticated;
revoke all on function public.azrance_increment_coupon_usage(text) from public, anon, authenticated;

grant execute on function public.azrance_reserve_inventory(integer, integer, text, text) to service_role;
grant execute on function public.azrance_deduct_inventory(integer, integer, boolean, text, text) to service_role;
grant execute on function public.azrance_release_inventory(integer, integer, text, text) to service_role;
grant execute on function public.azrance_restore_inventory(integer, integer, text, text, text) to service_role;
grant execute on function public.azrance_adjust_inventory(integer, integer, text, text, integer) to service_role;
grant execute on function public.azrance_expire_reservations(integer) to service_role;
grant execute on function public.azrance_increment_coupon_usage(text) to service_role;

-- 8. Row Level Security Policies
alter table public.warehouses enable row level security;
alter table public.collections enable row level security;
alter table public.wishlists enable row level security;
alter table public.product_bundles enable row level security;
alter table public.bundle_items enable row level security;
alter table public.shiprocket_webhook_events enable row level security;
alter table public.inventory enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.shipments enable row level security;
alter table public.shipment_tracking_events enable row level security;
alter table public.returns enable row level security;
alter table public.refunds enable row level security;
alter table public.cod_reconciliations enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.store_settings enable row level security;
alter table public.customers enable row level security;
alter table public.customer_addresses enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.coupons enable row level security;
alter table public.reviews enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.contact_inquiries enable row level security;
alter table public.admin_users enable row level security;

-- Public read-only catalogue policies
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'collections' and policyname = 'Public read active collections') then
    create policy "Public read active collections" on public.collections for select using (is_active = true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'product_bundles' and policyname = 'Public read active bundles') then
    create policy "Public read active bundles" on public.product_bundles for select using (is_active = true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'bundle_items' and policyname = 'Public read bundle items') then
    create policy "Public read bundle items" on public.bundle_items for select using (true);
  end if;
end $$;

-- Customer own-data policies
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'customers' and policyname = 'Customers read own profile') then
    create policy "Customers read own profile" on public.customers for select
      using (auth.uid() = auth_user_id or public.is_azrance_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'customer_addresses' and policyname = 'Customers manage own addresses') then
    create policy "Customers manage own addresses" on public.customer_addresses for all
      using (customer_id = public.current_customer_id() or public.is_azrance_admin())
      with check (customer_id = public.current_customer_id() or public.is_azrance_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'wishlists' and policyname = 'Customers manage own wishlist') then
    create policy "Customers manage own wishlist" on public.wishlists for all
      using (customer_id = public.current_customer_id() or public.is_azrance_admin())
      with check (customer_id = public.current_customer_id() or public.is_azrance_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'orders' and policyname = 'Customers read own orders') then
    create policy "Customers read own orders" on public.orders for select
      using (customer_id = public.current_customer_id() or public.is_azrance_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'order_items' and policyname = 'Customers read own order items') then
    create policy "Customers read own order items" on public.order_items for select
      using (exists (select 1 from public.orders o where o.id = order_id and (o.customer_id = public.current_customer_id() or public.is_azrance_admin())));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'returns' and policyname = 'Customers read own returns') then
    create policy "Customers read own returns" on public.returns for select
      using (customer_id = public.current_customer_id() or public.is_azrance_admin());
  end if;
end $$;

-- Admin-only policies for operational tables (anon/authenticated denied; service_role bypasses RLS)
do $$
declare
  t text;
begin
  foreach t in array array[
    'warehouses', 'inventory', 'inventory_movements', 'payments',
    'payment_webhook_events', 'shipments', 'shipment_tracking_events',
    'refunds', 'cod_reconciliations', 'notifications', 'audit_logs',
    'store_settings', 'admin_users', 'shiprocket_webhook_events',
    'newsletter_subscribers', 'contact_inquiries'
  ]
  loop
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'Admins full access') then
      execute format('create policy "Admins full access" on public.%I for all using (public.is_azrance_admin()) with check (public.is_azrance_admin())', t);
    end if;
  end loop;
end $$;
