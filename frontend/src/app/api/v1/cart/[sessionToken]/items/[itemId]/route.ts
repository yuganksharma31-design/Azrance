import { NextRequest, NextResponse } from "next/server";
import { getOptionalCustomer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getOrCreateCart, serializeCart } from "@/lib/commerce/cart";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ sessionToken: string; itemId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const { sessionToken, itemId } = await params;
    const numericItemId = Number(itemId);
    if (!Number.isInteger(numericItemId) || numericItemId <= 0) {
      return NextResponse.json({ detail: "Invalid item id" }, { status: 400 });
    }

    const body = await request.json();
    const customer = await getOptionalCustomer(request);
    const db = getSupabaseAdmin();
    const cart = await getOrCreateCart(sessionToken, customer?.customerId);

    const { data: item } = await db
      .from("cart_items")
      .select("id, variant_id, quantity")
      .eq("id", numericItemId)
      .eq("cart_id", cart.id)
      .maybeSingle();

    if (!item) {
      return NextResponse.json({ detail: "Cart item not found" }, { status: 404 });
    }

    if (body.quantity !== undefined && Number(body.quantity) <= 0) {
      await db.from("cart_items").delete().eq("id", item.id);
      return NextResponse.json(await serializeCart(sessionToken, customer?.customerId));
    }

    const targetVariantId = body.new_variant_id ? Number(body.new_variant_id) : item.variant_id;
    const targetQty = body.quantity !== undefined ? Number(body.quantity) : item.quantity;

    if (!Number.isInteger(targetQty) || targetQty <= 0 || targetQty > 25) {
      return NextResponse.json({ detail: "Quantity must be between 1 and 25" }, { status: 400 });
    }

    const { data: variant } = await db
      .from("product_variants")
      .select("id, is_active, inventory(quantity_on_hand, quantity_reserved, allow_backorder)")
      .eq("id", targetVariantId)
      .eq("is_active", true)
      .maybeSingle();

    if (!variant) {
      return NextResponse.json({ detail: "Target variant not found" }, { status: 404 });
    }

    const invRaw = Array.isArray(variant.inventory) ? variant.inventory[0] : variant.inventory;
    const avail = invRaw
      ? Math.max(0, Number(invRaw.quantity_on_hand) - Number(invRaw.quantity_reserved))
      : 0;
    if (!invRaw?.allow_backorder && avail < targetQty) {
      return NextResponse.json({ detail: `Only ${avail} units available` }, { status: 400 });
    }

    await db
      .from("cart_items")
      .update({
        variant_id: targetVariantId,
        quantity: targetQty,
        updated_at: new Date().toISOString(),
      })
      .eq("id", item.id);

    return NextResponse.json(await serializeCart(sessionToken, customer?.customerId));
  } catch (err) {
    console.error("PATCH /api/v1/cart/[sessionToken]/items/[itemId] failed:", err);
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to update item" },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    const { sessionToken, itemId } = await params;
    const numericItemId = Number(itemId);
    const customer = await getOptionalCustomer(request);
    const db = getSupabaseAdmin();
    const cart = await getOrCreateCart(sessionToken, customer?.customerId);

    if (Number.isInteger(numericItemId) && numericItemId > 0) {
      await db
        .from("cart_items")
        .delete()
        .eq("id", numericItemId)
        .eq("cart_id", cart.id);
    }

    return NextResponse.json(await serializeCart(sessionToken, customer?.customerId));
  } catch (err) {
    console.error("DELETE /api/v1/cart/[sessionToken]/items/[itemId] failed:", err);
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to remove item" },
      { status: 400 }
    );
  }
}
