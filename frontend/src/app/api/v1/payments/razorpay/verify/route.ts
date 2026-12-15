import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { fetchRazorpayPayment, verifyRazorpayCheckoutSignature } from "@/lib/commerce/razorpay";
import { confirmPrepaidOrder, markPaymentAuthorized } from "@/lib/commerce/orders";
import { recordAuditLog } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const orderNumber = String(body?.order_number || "").trim();
    const razorpayOrderId = String(body?.razorpay_order_id || "").trim();
    const razorpayPaymentId = String(body?.razorpay_payment_id || "").trim();
    const razorpaySignature = String(body?.razorpay_signature || "").trim();
    const paymentMethodHint = body?.payment_method ? String(body.payment_method) : null;

    if (!orderNumber || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json({ detail: "Missing Razorpay verification fields" }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    const { data: order } = await db
      .from("orders")
      .select("*")
      .eq("order_number", orderNumber)
      .maybeSingle();

    if (!order) {
      return NextResponse.json({ detail: "Order not found" }, { status: 404 });
    }

    const { data: payment } = await db
      .from("payments")
      .select("*")
      .eq("order_id", order.id)
      .eq("razorpay_order_id", razorpayOrderId)
      .maybeSingle();

    if (!payment) {
      return NextResponse.json({ detail: "Payment record not found" }, { status: 404 });
    }

    if (payment.status === "captured" && order.payment_status === "captured") {
      return NextResponse.json({
        verified: true,
        captured: true,
        order_number: order.order_number,
        order_status: order.order_status,
        payment_status: order.payment_status,
        razorpay_payment_id: payment.razorpay_payment_id,
      });
    }

    if (!verifyRazorpayCheckoutSignature(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
      await db
        .from("payments")
        .update({ status: "failed", failure_reason: "Invalid Razorpay signature" })
        .eq("id", payment.id);
      await db
        .from("orders")
        .update({ payment_status: "failed", order_status: "Payment Failed" })
        .eq("id", order.id);
      await db.from("order_status_history").insert({
        order_id: order.id,
        order_status: "Payment Failed",
        payment_status: "failed",
        shipping_status: order.shipping_status,
        note: "Razorpay signature verification failed.",
        actor: "security",
      });
      await recordAuditLog({
        actorType: "system",
        action: "razorpay_signature_failed",
        entityType: "order",
        entityId: String(order.id),
        details: { order_number: order.order_number, razorpay_order_id: razorpayOrderId },
      });
      return NextResponse.json({ detail: "Payment signature verification failed" }, { status: 400 });
    }

    const remote = await fetchRazorpayPayment(razorpayPaymentId);
    const expectedPaise = Math.round(Number(payment.amount) * 100);
    if (remote.amount !== undefined && remote.amount !== null && Number(remote.amount) !== expectedPaise) {
      return NextResponse.json({ detail: "Payment amount mismatch detected" }, { status: 400 });
    }
    if (remote.currency && remote.currency !== payment.currency) {
      return NextResponse.json({ detail: "Payment currency mismatch detected" }, { status: 400 });
    }

    const method = paymentMethodHint || (remote.method ? String(remote.method) : null);

    if (remote.status === "authorized" && !remote.captured) {
      const updated = await markPaymentAuthorized({
        orderId: order.id,
        paymentId: payment.id,
        razorpayPaymentId,
        razorpaySignature,
        method,
        actor: "razorpay_checkout_verify",
      });
      return NextResponse.json({
        verified: true,
        captured: false,
        order_number: order.order_number,
        order_status: updated?.order_status ?? "Authorized",
        payment_status: updated?.payment_status ?? "authorized",
        razorpay_payment_id: razorpayPaymentId,
      });
    }

    if (remote.status !== "captured" && !remote.captured) {
      return NextResponse.json(
        { detail: `Payment not captured (status=${remote.status})` },
        { status: 400 }
      );
    }

    const confirmed = await confirmPrepaidOrder({
      orderId: order.id,
      paymentId: payment.id,
      razorpayPaymentId,
      razorpaySignature,
      method,
      actor: "razorpay_checkout_verify",
    });

    return NextResponse.json({
      verified: true,
      captured: true,
      order_number: order.order_number,
      order_status: confirmed.order_status,
      payment_status: confirmed.payment_status,
      razorpay_payment_id: razorpayPaymentId,
    });
  } catch (err) {
    console.error("POST /api/v1/payments/razorpay/verify failed:", err);
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Payment verification failed" },
      { status: 400 }
    );
  }
}
