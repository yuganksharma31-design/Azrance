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
    const code = String(body?.code || "").trim().toUpperCase();
    if (!code) {
      return NextResponse.json({ detail: "Please enter a coupon code" }, { status: 400 });
    }

    const customer = await getOptionalCustomer(request);
    const db = getSupabaseAdmin();
    const cart = await getOrCreateCart(sessionToken, customer?.customerId);

    const { data: coupon } = await db
      .from("coupons")
      .select("*")
      .eq("code", code)
      .eq("is_active", true)
      .maybeSingle();

    if (!coupon) {
      return NextResponse.json({ detail: "Invalid or expired coupon code" }, { status: 400 });
    }

    const now = Date.now();
    if (coupon.starts_at && now < new Date(coupon.starts_at).getTime()) {
      return NextResponse.json({ detail: "This coupon is not active yet" }, { status: 400 });
    }
    if (coupon.expires_at && now > new Date(coupon.expires_at).getTime()) {
      return NextResponse.json({ detail: "This coupon has expired" }, { status: 400 });
    }
    if (coupon.usage_limit !== null && coupon.times_used >= coupon.usage_limit) {
      return NextResponse.json({ detail: "This coupon has reached its usage limit" }, { status: 400 });
    }

    const currentCart = await serializeCart(sessionToken, customer?.customerId);
    if (currentCart.subtotal < Number(coupon.min_order_amount ?? 0)) {
      return NextResponse.json(
        { detail: `Minimum order amount of ₹${coupon.min_order_amount} required for ${coupon.code}` },
        { status: 400 }
      );
    }

    await db.from("carts").update({ coupon_code: coupon.code }).eq("id", cart.id);
    return NextResponse.json(await serializeCart(sessionToken, customer?.customerId));
  } catch (err) {
    console.error("POST /api/v1/cart/[sessionToken]/coupon failed:", err);
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to apply coupon" },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    const { sessionToken } = await params;
    const customer = await getOptionalCustomer(request);
    const db = getSupabaseAdmin();
    const cart = await getOrCreateCart(sessionToken, customer?.customerId);
    await db.from("carts").update({ coupon_code: null }).eq("id", cart.id);
    return NextResponse.json(await serializeCart(sessionToken, customer?.customerId));
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to remove coupon" },
      { status: 400 }
    );
  }
}
