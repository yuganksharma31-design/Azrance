import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();

    const [invRes, movRes, whRes] = await Promise.all([
      db
        .from("inventory")
        .select(`
          id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold, allow_backorder, updated_at,
          product_variants!inner (id, sku, size_label, volume_ml, price, is_active, products!inner(id, name, slug, category, is_active))
        `)
        .order("quantity_on_hand", { ascending: true }),
      db
        .from("inventory_movements")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
      db.from("warehouses").select("*").order("is_default", { ascending: false }),
    ]);

    if (invRes.error) throw new Error(invRes.error.message);

    const inventory = (invRes.data ?? []).map((row: Record<string, unknown>) => {
      const v = Array.isArray(row.product_variants) ? row.product_variants[0] : (row.product_variants as Record<string, unknown>);
      const p = v && (Array.isArray(v.products) ? v.products[0] : (v.products as Record<string, unknown>));
      const onHand = Number(row.quantity_on_hand ?? 0);
      const reserved = Number(row.quantity_reserved ?? 0);
      const committed = Number(row.quantity_committed ?? 0);
      const available = Math.max(0, onHand - reserved);
      const threshold = Number(row.low_stock_threshold ?? 10);
      return {
        id: Number(row.id),
        variant_id: Number(row.variant_id),
        sku: String(v?.sku ?? ""),
        product_name: String(p?.name ?? ""),
        product_slug: String(p?.slug ?? ""),
        size_label: String(v?.size_label ?? ""),
        price: Number(v?.price ?? 0),
        quantity_on_hand: onHand,
        quantity_reserved: reserved,
        quantity_committed: committed,
        available,
        low_stock_threshold: threshold,
        allow_backorder: Boolean(row.allow_backorder),
        is_low_stock: available <= threshold,
        is_out_of_stock: available <= 0,
        updated_at: row.updated_at,
      };
    });

    const warehouses = !whRes.error && whRes.data?.length
      ? whRes.data
      : [
          {
            id: 1,
            code: "BOM-MW",
            name: "Mumbai Atelier — Malad West",
            city: "Mumbai",
            state: "Maharashtra",
            pincode: "400095",
            is_default: true,
            is_active: true,
          },
        ];

    return NextResponse.json({
      inventory,
      movements: movRes.data ?? [],
      warehouses,
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
