import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { verifyRazorpayWebhookSignature } from "@/lib/commerce/razorpay";
import { confirmPrepaidOrder, markPaymentAuthorized } from "@/lib/commerce/orders";
import { dispatchOrderNotification } from "@/lib/commerce/notifications";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-razorpay-signature") || "";
    const headerEventId = request.headers.get("x-razorpay-event-id") || "";

    if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
      return NextResponse.json({ detail: "Invalid webhook signature" }, { status: 400 });
    }

    const data = JSON.parse(rawBody || "{}") as Record<string, unknown>;
    const eventType = String(data.event || "");
    const eventId =
      headerEventId ||
      (data.event_id ? String(data.event_id) : `${eventType}:${String(data.created_at ?? "")}`);

    const db = getSupabaseAdmin();

    // Idempotency check
    const { data: existingEvt } = await db
      .from("payment_webhook_events")
      .select("id")
      .eq("event_id", eventId)
      .maybeSingle();

    if (existingEvt) {
      return NextResponse.json({ status: "duplicate_ignored", event_id: eventId });
    }

    const payloadObj = (data.payload ?? {}) as Record<string, Record<string, Record<string, unknown>>>;
    const payEntity = payloadObj.payment?.entity ?? {};
    const ordEntity = payloadObj.order?.entity ?? {};
    const refEntity = payloadObj.refund?.entity ?? {};

    const rzpOrderId = (payEntity.order_id || ordEntity.id) ? String(payEntity.order_id || ordEntity.id) : null;
    const rzpPaymentId = (payEntity.id || refEntity.payment_id) ? String(payEntity.id || refEntity.payment_id) : null;

    const { data: evtRow, error: evtErr } = await db
      .from("payment_webhook_events")
      .insert({
        provider: "razorpay",
        event_id: eventId,
        event_type: eventType,
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPaymentId,
        signature_verified: true,
        processed: false,
        payload_json: rawBody,
      })
      .select("id")
      .single();

    if (evtErr) {
      return NextResponse.json({ status: "duplicate_ignored", event_id: eventId });
    }

    let note = `Event ${eventType} logged`;

    if (eventType === "payment.authorized" && rzpOrderId) {
      const { data: payment } = await db
        .from("payments")
        .select("*")
        .eq("razorpay_order_id", rzpOrderId)
        .maybeSingle();

      if (payment && payment.status !== "captured") {
        const updated = await markPaymentAuthorized({
          orderId: payment.order_id,
          paymentId: payment.id,
          razorpayPaymentId: rzpPaymentId || payment.razorpay_payment_id || "",
          razorpaySignature: payment.razorpay_signature,
          method: payEntity.method ? String(payEntity.method) : null,
          actor: "webhook:payment.authorized",
        });
        note = `Order ${updated?.order_number ?? payment.order_id} authorized via webhook`;
      }
    } else if ((eventType === "payment.captured" || eventType === "order.paid") && rzpOrderId) {
      const { data: payment } = await db
        .from("payments")
        .select("*")
        .eq("razorpay_order_id", rzpOrderId)
        .maybeSingle();

      if (payment) {
        const confirmed = await confirmPrepaidOrder({
          orderId: payment.order_id,
          paymentId: payment.id,
          razorpayPaymentId: rzpPaymentId || payment.razorpay_payment_id || "",
          razorpaySignature: payment.razorpay_signature,
          method: payEntity.method ? String(payEntity.method) : null,
          actor: `webhook:${eventType}`,
        });
        note = `Order ${confirmed.order_number} confirmed via webhook`;
      }
    } else if (eventType === "payment.failed" && rzpOrderId) {
      const { data: payment } = await db
        .from("payments")
        .select("*")
        .eq("razorpay_order_id", rzpOrderId)
        .maybeSingle();

      if (payment && payment.status !== "captured") {
        await db
          .from("payments")
          .update({
            status: "failed",
            failure_reason: String(payEntity.error_description || "Payment failed"),
          })
          .eq("id", payment.id);

        const { data: order } = await db
          .from("orders")
          .select("*")
          .eq("id", payment.order_id)
          .maybeSingle();

        if (order && order.payment_status !== "captured") {
          await db
            .from("orders")
            .update({ payment_status: "failed", order_status: "Payment Failed" })
            .eq("id", order.id);
          await dispatchOrderNotification({ ...order, order_status: "Payment Failed" }, "payment_failure");
        }
        note = "Failure recorded via webhook";
      }
    } else if ((eventType === "refund.created" || eventType === "refund.processed") && refEntity.id) {
      const refStatus = eventType === "refund.processed" ? "processed" : "pending";
      await db
        .from("refunds")
        .update({ status: refStatus })
        .eq("razorpay_refund_id", String(refEntity.id));
      note = `Refund ${refEntity.id} marked ${refStatus}`;
    }

    if (evtRow?.id) {
      await db
        .from("payment_webhook_events")
        .update({ processed: true, processing_note: note })
        .eq("id", evtRow.id);
    }

    return NextResponse.json({ status: "processed", event_id: eventId, note });
  } catch (err) {
    console.error("POST /api/v1/payments/razorpay/webhook failed:", err);
    return NextResponse.json({ detail: "Webhook processing failed" }, { status: 400 });
  }
}
