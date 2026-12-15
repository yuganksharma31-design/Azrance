import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { verifyShiprocketWebhookToken } from "@/lib/commerce/shiprocket";
import { dispatchOrderNotification } from "@/lib/commerce/notifications";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const apiKeyHeader = request.headers.get("x-api-key") || "";
    if (!verifyShiprocketWebhookToken(apiKeyHeader)) {
      return NextResponse.json({ detail: "Invalid Shiprocket webhook token" }, { status: 401 });
    }

    const rawBody = await request.text();
    const payload = JSON.parse(rawBody || "{}") as Record<string, unknown>;
    const awb = String(payload.awb || payload.awb_code || "").trim();
    const srOrderId = String(payload.order_id || "").trim();
    const currentStatus = String(payload.current_status || payload.status || "").trim();
    const timestamp = String(payload.current_timestamp || payload.etd || "");
    const eventHash = crypto
      .createHash("sha256")
      .update(`${awb}|${srOrderId}|${currentStatus}|${timestamp}`)
      .digest("hex");

    const db = getSupabaseAdmin();

    // Idempotency check if shiprocket_webhook_events table exists
    const dupCheck = await db
      .from("shiprocket_webhook_events")
      .select("id")
      .eq("event_key", eventHash)
      .maybeSingle();

    if (!dupCheck.error && dupCheck.data) {
      return NextResponse.json({ status: "duplicate_ignored", event_key: eventHash });
    }

    let shipment: Record<string, unknown> | null = null;
    if (awb) {
      const { data } = await db
        .from("shipments")
        .select("*, shipment_tracking_events(*)")
        .eq("awb_code", awb)
        .maybeSingle();
      shipment = data;
    } else if (srOrderId) {
      const { data } = await db
        .from("shipments")
        .select("*, shipment_tracking_events(*)")
        .eq("shiprocket_order_id", srOrderId)
        .maybeSingle();
      shipment = data;
    }

    if (!shipment) {
      return NextResponse.json({
        status: "ignored",
        reason: "Shipment not found for webhook payload",
      });
    }

    const { data: order } = await db
      .from("orders")
      .select("*")
      .eq("id", Number(shipment.order_id))
      .maybeSingle();

    if (!order) {
      return NextResponse.json({ status: "ignored" });
    }

    if (currentStatus) {
      await db
        .from("shipments")
        .update({ status: currentStatus, updated_at: new Date().toISOString() })
        .eq("id", Number(shipment.id));
    }

    const activityText = String(payload.activity || `Courier status: ${currentStatus}`);
    const locationText = payload.location || payload.city ? String(payload.location || payload.city) : null;
    const recentEvents = (shipment.shipment_tracking_events ?? []) as Array<Record<string, unknown>>;
    const alreadyLogged = recentEvents
      .slice(0, 5)
      .some((ev) => ev.status === currentStatus && ev.activity === activityText);

    if (!alreadyLogged && currentStatus) {
      await db.from("shipment_tracking_events").insert({
        shipment_id: Number(shipment.id),
        status: currentStatus,
        activity: activityText,
        location: locationText,
        event_time: new Date().toISOString(),
      });
    }

    const stLow = currentStatus.toLowerCase();
    let nextOrderStatus = String(order.order_status);
    let nextShipStatus = String(order.shipping_status);
    let rtoStatusUpdate: string | null = null;
    let pickupStatusUpdate: string | null = null;
    let notifEvent: string | null = null;

    if (stLow.includes("rto")) {
      const isRtoDel = stLow.includes("delivered");
      nextOrderStatus = isRtoDel ? "RTO Delivered" : "RTO Initiated";
      nextShipStatus = isRtoDel ? "rto_delivered" : "rto_initiated";
      rtoStatusUpdate = currentStatus;
    } else if (stLow.includes("return")) {
      nextOrderStatus = "Returned";
      nextShipStatus = "returned";
    } else if (stLow.includes("cancel")) {
      nextShipStatus = "cancelled";
    } else if (stLow.includes("delivered")) {
      nextOrderStatus = "Delivered";
      nextShipStatus = "delivered";
      notifEvent = "delivered";
      if (order.payment_method === "cod") {
        await db
          .from("cod_reconciliations")
          .update({ collection_status: "collected_by_courier" })
          .eq("order_id", order.id)
          .eq("collection_status", "pending_collection");
      }
    } else if (stLow.includes("out for delivery") || stLow.includes("ofd")) {
      nextOrderStatus = "Out for Delivery";
      nextShipStatus = "out_for_delivery";
      notifEvent = "out_for_delivery";
    } else if (stLow.includes("transit")) {
      nextOrderStatus = "In Transit";
      nextShipStatus = "in_transit";
    } else if (stLow.includes("picked") || stLow.includes("shipped") || stLow.includes("dispatched")) {
      nextOrderStatus = "Shipped";
      nextShipStatus = "shipped";
      notifEvent = "order_shipped";
    } else if (stLow.includes("pickup")) {
      nextOrderStatus = "Pickup Scheduled";
      nextShipStatus = "pickup_scheduled";
      pickupStatusUpdate = "scheduled";
    } else if (stLow.includes("shipment created") || stLow.includes("awb")) {
      nextOrderStatus = "Ready to Ship";
      nextShipStatus = "shipment_created";
    } else if (stLow.includes("confirmed") || stLow === "new") {
      if (order.order_status === "Pending Payment") nextOrderStatus = "Confirmed";
      nextShipStatus = "shipment_created";
    }

    if (rtoStatusUpdate || pickupStatusUpdate) {
      await db
        .from("shipments")
        .update({
          ...(rtoStatusUpdate ? { rto_status: rtoStatusUpdate } : {}),
          ...(pickupStatusUpdate ? { pickup_status: pickupStatusUpdate } : {}),
        })
        .eq("id", Number(shipment.id));
    }

    const orderPatch: Record<string, unknown> = {
      order_status: nextOrderStatus,
      shipping_status: nextShipStatus,
      updated_at: new Date().toISOString(),
    };
    if (nextOrderStatus === "Delivered") {
      orderPatch.delivered_at = new Date().toISOString();
    }

    const ordRes = await db.from("orders").update(orderPatch).eq("id", order.id);
    if (ordRes.error && /column .* does not exist/i.test(ordRes.error.message)) {
      await db
        .from("orders")
        .update({ order_status: nextOrderStatus, shipping_status: nextShipStatus })
        .eq("id", order.id);
    }

    await db.from("order_status_history").insert({
      order_id: order.id,
      order_status: nextOrderStatus,
      payment_status: order.payment_status,
      shipping_status: nextShipStatus,
      note: `Shiprocket webhook (${awb || srOrderId}): ${currentStatus}`,
      actor: "webhook:shiprocket",
    });

    if (notifEvent) {
      await dispatchOrderNotification(
        { ...order, order_status: nextOrderStatus },
        notifEvent,
        {
          status: currentStatus,
          awb: String(shipment.awb_code || awb || ""),
          tracking_url: String(shipment.tracking_url || ""),
        }
      );
    }

    if (!dupCheck.error) {
      await db.from("shiprocket_webhook_events").insert({
        event_key: eventHash,
        awb: awb || null,
        shiprocket_order_id: srOrderId || null,
        status: currentStatus || null,
        payload_json: rawBody,
        processed: true,
        processing_note: `Updated ${order.order_number} -> ${nextOrderStatus}`,
      });
    }

    return NextResponse.json({
      status: "updated",
      order_number: order.order_number,
      order_status: nextOrderStatus,
    });
  } catch (err) {
    console.error("POST /api/v1/shipping/webhook failed:", err);
    return NextResponse.json({ detail: "Webhook processing error" }, { status: 400 });
  }
}
