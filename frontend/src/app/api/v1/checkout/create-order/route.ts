import { NextRequest, NextResponse } from "next/server";
import { getClientIp, getOptionalCustomer } from "@/lib/auth/session";
import { getServerConfig } from "@/lib/env";
import { createOrderFromCart } from "@/lib/commerce/orders";
import { checkRateLimit } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request) || "anon";
    if (!checkRateLimit(`checkout:${ip}`, 20, 60_000)) {
      return NextResponse.json({ detail: "Too many checkout requests. Please wait a moment." }, { status: 429 });
    }

    const body = await request.json();
    const customer = await getOptionalCustomer(request);
    const cfg = getServerConfig();

    const res = await createOrderFromCart(body, customer?.customerId);
    const order = res.order as Record<string, unknown>;
    const payment = res.payment as Record<string, unknown> | null;

    return NextResponse.json({
      idempotent_replay: res.idempotent_replay,
      order: {
        id: order.id,
        order_number: order.order_number,
        order_status: order.order_status,
        payment_status: order.payment_status,
        shipping_status: order.shipping_status,
        payment_method: order.payment_method,
        total_amount: Number(order.total_amount),
        subtotal: Number(order.subtotal),
        discount_amount: Number(order.discount_amount),
        tax_amount: Number(order.tax_amount),
        shipping_charge: Number(order.shipping_charge),
        cod_fee: Number(order.cod_fee),
        estimated_delivery_date: order.estimated_delivery_date,
      },
      razorpay:
        order.payment_method === "razorpay" && payment
          ? {
              key_id: cfg.razorpay.keyId,
              order_id: payment.razorpay_order_id,
              amount_paise: Math.round(Number(order.total_amount) * 100),
              currency: "INR",
              mode: payment.mode || cfg.razorpay.mode,
              name: "AZRANCE — Taha'if of Love",
              description: `Order ${order.order_number}`,
              prefill: {
                name: order.customer_name,
                email: order.customer_email,
                contact: order.customer_phone,
              },
            }
          : null,
    });
  } catch (err) {
    console.error("POST /api/v1/checkout/create-order failed:", err);
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Could not place order" },
      { status: 400 }
    );
  }
}
