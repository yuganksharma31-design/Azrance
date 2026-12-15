import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { dispatchOrderNotification } from "@/lib/commerce/notifications";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const orderNumber = String(body?.order_number || "").trim();
    const razorpayOrderId = String(body?.razorpay_order_id || "").trim();
    const razorpayPaymentId = body?.razorpay_payment_id ? String(body.razorpay_payment_id) : null;
    const reason = sanitizeText(body?.reason || "Payment failed", 500);

    const db = getSupabaseAdmin();
    const { data: order } = await db
      .from("orders")
      .select("*")
      .eq("order_number", orderNumber)
      .maybeSingle();

    if (!order) {
      return NextResponse.json({ detail: "Order not found" }, { status: 404 });
    }

    if (razorpayOrderId) {
      const { data: payment } = await db
        .from("payments")
        .select("id, status")
        .eq("order_id", order.id)
        .eq("razorpay_order_id", razorpayOrderId)
        .maybeSingle();

      if (payment && payment.status !== "captured") {
        await db
          .from("payments")
          .update({
            status: "failed",
            failure_reason: reason,
            ...(razorpayPaymentId ? { razorpay_payment_id: razorpayPaymentId } : {}),
          })
          .eq("id", payment.id);
      }
    }

    if (order.payment_status !== "captured") {
      await db
        .from("orders")
        .update({ payment_status: "failed", order_status: "Payment Failed" })
        .eq("id", order.id);

      await db.from("order_status_history").insert({
        order_id: order.id,
        order_status: "Payment Failed",
        payment_status: "failed",
        shipping_status: order.shipping_status,
        note: `Payment failed: ${reason}`,
        actor: "customer",
      });

      await dispatchOrderNotification(
        { ...order, order_status: "Payment Failed" },
        "payment_failure"
      );

      return NextResponse.json({
        recorded: true,
        order_status: "Payment Failed",
        payment_status: "failed",
      });
    }

    return NextResponse.json({
      recorded: true,
      order_status: order.order_status,
      payment_status: order.payment_status,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Could not record payment failure" },
      { status: 400 }
    );
  }
}
