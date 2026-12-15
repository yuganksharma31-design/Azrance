import { NextRequest, NextResponse } from "next/server";
import { getOptionalCustomer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getOrCreateCart, serializeCart } from "@/lib/commerce/cart";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ sessionToken: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const { sessionToken } = await params;
    const body = await request.json();
    const variantId = Number(body?.variant_id);
    const quantity = Number(body?.quantity ?? 1);

    if (!Number.isInteger(variantId) || variantId <= 0) {
      return NextResponse.json({ detail: "Invalid variant_id" }, { status: 400 });
    }
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 25) {
      return NextResponse.json({ detail: "Quantity must be between 1 and 25" }, { status: 400 });
    }

    const customer = await getOptionalCustomer(request);
    const db = getSupabaseAdmin();
    const cart = await getOrCreateCart(sessionToken, customer?.customerId, customer?.email);

    const { data: variant } = await db
      .from("product_variants")
      .select("id, is_active, inventory(quantity_on_hand, quantity_reserved, allow_backorder)")
      .eq("id", variantId)
      .eq("is_active", true)
      .maybeSingle();

    if (!variant) {
      return NextResponse.json({ detail: "Product variant not found" }, { status: 404 });
    }

    const invRaw = Array.isArray(variant.inventory) ? variant.inventory[0] : variant.inventory;
    const avail = invRaw
      ? Math.max(0, Number(invRaw.quantity_on_hand) - Number(invRaw.quantity_reserved))
      : 0;
    const allowBackorder = Boolean(invRaw?.allow_backorder);

    const { data: existing } = await db
      .from("cart_items")
      .select("id, quantity")
      .eq("cart_id", cart.id)
      .eq("variant_id", variantId)
      .maybeSingle();

    const newQty = (existing?.quantity ?? 0) + quantity;
    if (!allowBackorder && avail < newQty) {
      return NextResponse.json(
        { detail: `Only ${avail} units available in stock` },
        { status: 400 }
      );
    }

    if (existing) {
      await db
        .from("cart_items")
        .update({ quantity: newQty, updated_at: new Date().toISOString() })
        .eq("id", existing.id);
    } else {
      await db.from("cart_items").insert({
        cart_id: cart.id,
        variant_id: variantId,
        quantity,
      });
    }

    await db.from("carts").update({ updated_at: new Date().toISOString() }).eq("id", cart.id);

    const updated = await serializeCart(sessionToken, customer?.customerId);
    return NextResponse.json(updated);
  } catch (err) {
    console.error("POST /api/v1/cart/[sessionToken]/items failed:", err);
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to add item" },
      { status: 400 }
    );
  }
}
