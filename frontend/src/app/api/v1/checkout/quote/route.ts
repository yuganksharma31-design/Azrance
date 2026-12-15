import { NextRequest, NextResponse } from "next/server";
import { calculateQuote } from "@/lib/commerce/orders";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const sessionToken = String(body?.session_token || "").trim();
    if (!sessionToken) {
      return NextResponse.json({ detail: "session_token is required" }, { status: 400 });
    }

    const quote = await calculateQuote({
      sessionToken,
      pincode: body?.pincode ? String(body.pincode) : undefined,
      paymentMethod: body?.payment_method ? String(body.payment_method) : "razorpay",
      courierId: body?.courier_id ? Number(body.courier_id) : undefined,
      couponCode: body?.coupon_code !== undefined ? body.coupon_code : undefined,
    });

    return NextResponse.json({
      currency: quote.currency,
      subtotal: quote.subtotal,
      discount_amount: quote.discount_amount,
      coupon_code: quote.coupon_code,
      tax_amount: quote.tax_amount,
      tax_inclusive: quote.tax_inclusive,
      shipping_charge: quote.shipping_charge,
      cod_fee: quote.cod_fee,
      configured_cod_fee: quote.configured_cod_fee,
      cod_enabled: quote.cod_enabled,
      cod_max_order_amount: quote.cod_max_order_amount,
      total_amount: quote.total_amount,
      total_weight_grams: quote.total_weight_grams,
      contains_alcohol: quote.contains_alcohol,
      serviceability: quote.serviceability,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Quote calculation failed" },
      { status: 400 }
    );
  }
}
