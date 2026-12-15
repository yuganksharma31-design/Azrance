import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerConfig } from "@/lib/env";
import { createRazorpayOrder } from "@/lib/commerce/razorpay";
import { reserveStock } from "@/lib/commerce/inventory";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderNumber: string }> };

export async function POST(_request: NextRequest, { params }: Ctx) {
  try {
    const { orderNumber } = await params;
    const cfg = getServerConfig();
    const db = getSupabaseAdmin();

    const { data: order } = await db
      .from("orders")
      .select("*, order_items(*)")
      .eq("order_number", orderNumber)
      .maybeSingle();

    if (!order) {
      return NextResponse.json({ detail: "Order not found" }, { status: 404 });
    }
    if (order.payment_method !== "razorpay") {
      return NextResponse.json(
        { detail: "Only Razorpay orders support online payment retry" },
        { status: 400 }
      );
    }
    if (order.payment_status === "captured") {
      return NextResponse.json({ detail: "Order is already paid" }, { status: 400 });
    }
    if (order.order_status === "Cancelled" && !order.stock_reserved && !order.stock_deducted) {
      return NextResponse.json(
        { detail: "Order reservation has expired or order was cancelled. Please create a new order." },
        { status: 400 }
      );
    }

    // Ensure stock is reserved if a previous reservation was released
    if (!order.stock_reserved && !order.stock_deducted) {
      const items = (order.order_items ?? []) as Array<{ variant_id: number | null; quantity: number }>;
      for (const item of items) {
        if (item.variant_id) {
          await reserveStock(item.variant_id, item.quantity, order.order_number, "payment_retry");
        }
      }
      await db.from("orders").update({ stock_reserved: true }).eq("id", order.id);
    }

    const rzpOrder = await createRazorpayOrder({
      amountInr: Number(order.total_amount),
      receipt: `${order.order_number}-R${crypto.randomInt(100, 999)}`,
      notes: { order_number: order.order_number, retry: "true" },
    });

    await db.from("payments").insert({
      order_id: order.id,
      provider: "razorpay",
      mode: rzpOrder.mode || cfg.razorpay.mode,
      razorpay_order_id: rzpOrder.id,
      amount: order.total_amount,
      currency: "INR",
      status: "created",
      raw_response_json: JSON.stringify(rzpOrder),
    });

    await db
      .from("orders")
      .update({
        order_status: "Pending Payment",
        payment_status: "pending",
      })
      .eq("id", order.id);

    await db.from("order_status_history").insert({
      order_id: order.id,
      order_status: "Pending Payment",
      payment_status: "pending",
      shipping_status: order.shipping_status,
      note: `Payment retry initiated (${rzpOrder.id}).`,
      actor: "customer",
    });

    return NextResponse.json({
      order_number: order.order_number,
      razorpay: {
        key_id: cfg.razorpay.keyId,
        order_id: rzpOrder.id,
        amount_paise: Math.round(Number(order.total_amount) * 100),
        currency: "INR",
        mode: rzpOrder.mode || cfg.razorpay.mode,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Could not retry payment" },
      { status: 400 }
    );
  }
}
