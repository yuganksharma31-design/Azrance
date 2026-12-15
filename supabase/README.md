# Supabase Database Migrations

This directory contains version-controlled PostgreSQL migrations for the AZRANCE e-commerce platform.

## Migration Files

1. `migrations/202612160001_azrance_schema_extensions.sql`
   - Adds `warehouses` (seeded with default Mumbai Atelier `BOM-MW`, pincode `400095`), `collections`, `wishlists`, `product_bundles`, `bundle_items`, and `shiprocket_webhook_events`.
   - Extends `inventory`, `inventory_movements`, `orders`, and `carts` with multi-warehouse readiness, reservation expiry (`reserved_until`), order risk flags, and abandoned-cart timestamps.
   - Adds performance indexes for products, variants, orders, inventory movements, reviews, and audit logs.

2. `migrations/202612160002_azrance_atomic_rpcs_and_rls.sql`
   - Creates `is_azrance_admin()` and `current_customer_id()` security-definer helpers.
   - Creates `FOR UPDATE` row-locked atomic RPC functions:
     - `azrance_reserve_inventory`
     - `azrance_deduct_inventory`
     - `azrance_release_inventory`
     - `azrance_restore_inventory`
     - `azrance_adjust_inventory`
     - `azrance_expire_reservations`
     - `azrance_increment_coupon_usage`
   - Enables Row-Level Security (RLS) and least-privilege policies across all operational and customer tables.

## How to Apply in Supabase

Open **Supabase Dashboard → SQL Editor** and execute `202612160001_azrance_schema_extensions.sql` followed by `202612160002_azrance_atomic_rpcs_and_rls.sql` (or push via `supabase db push` when linked with the Supabase CLI).
