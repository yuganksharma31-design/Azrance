import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerConfig } from "@/lib/env";
import {
  assignAwb,
  createAdhocOrder,
  generateInvoice,
  generateLabel,
  schedulePickup,
} from "@/lib/commerce/shiprocket";
import { dispatchOrderNotification } from "@/lib/commerce/notifications";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["operations", "fulfillment"]);
    const { orderId } = await params;
    const id = Number(orderId);
    const body = await request.json().catch(() => ({}));
    const cfg = getServerConfig();
    const db = getSupabaseAdmin();

    const { data: order } = await db
      .from("orders")
      .select("*, order_items(*), shipments(*)")
      .eq("id", id)
      .maybeSingle();

    if (!order) return NextResponse.json({ detail: "Order not found" }, { status: 404 });
    if (order.order_status === "Cancelled") {
      return NextResponse.json({ detail: "Cannot create shipment for a cancelled order" }, { status: 400 });
    }
    if (order.payment_method === "razorpay" && order.payment_status !== "captured") {
      return NextResponse.json({ detail: "Cannot create shipment for unpaid prepaid order" }, { status: 400 });
    }

    const shipments = (order.shipments ?? []) as Array<Record<string, unknown>>;
    const existingForward = shipments.find(
      (s) => s.shipment_type === "forward" && s.status !== "Cancelled"
    );
    if (existingForward) {
      return NextResponse.json({
        idempotent_replay: true,
        shiprocket_order_id: existingForward.shiprocket_order_id,
        shiprocket_shipment_id: existingForward.shiprocket_shipment_id,
        awb_code: existingForward.awb_code,
        courier_name: existingForward.courier_name,
        label_url: existingForward.label_url,
        invoice_url: existingForward.invoice_url,
        tracking_url: existingForward.tracking_url,
        pickup_scheduled_date: existingForward.pickup_scheduled_date,
      });
    }

    const items = (order.order_items ?? []) as Array<Record<string, unknown>>;
    const orderDate = new Date(order.created_at).toISOString().replace("T", " ").slice(0, 16);
    const totalWeight = Math.max(
      0.28,
      items.reduce((s, i) => s + Number(i.quantity || 1) * 0.28, 0)
    );

    const srOrderRes = await createAdhocOrder({
      order_id: order.order_number,
      order_date: orderDate,
      pickup_location: cfg.shiprocket.pickupLocation,
      billing_customer_name: order.customer_name,
      billing_last_name: "",
      billing_address: `${order.shipping_house_building}, ${order.shipping_street}`,
      billing_city: order.shipping_city,
      billing_pincode: order.shipping_pincode,
      billing_state: order.shipping_state,
      billing_country: order.shipping_country || "India",
      billing_email: order.customer_email,
      billing_phone: order.customer_phone,
      shipping_is_billing: true,
      order_items: items.map((i) => ({
        name: i.product_name,
        sku: i.sku,
        units: i.quantity,
        selling_price: Number(i.unit_price),
        hsn: 33030050,
      })),
      payment_method: order.payment_method === "cod" ? "COD" : "Prepaid",
      sub_total: Number(order.total_amount),
      length: 15,
      breadth: 10,
      height: 10,
      weight: totalWeight,
    });

    const srOrderId = String(srOrderRes.order_id);
    const srShipId = String(srOrderRes.shipment_id);
    const courierId = body?.courier_id ? Number(body.courier_id) : order.selected_courier_id;

    const awbRes = await assignAwb(srShipId, courierId);
    const awbData = ((awbRes.response as Record<string, unknown>)?.data ?? {}) as Record<string, unknown>;
    const awbCode = awbData.awb_code ? String(awbData.awb_code) : null;
    const courierName = String(
      awbData.courier_name || order.selected_courier_name || "Surface Courier"
    );

    const labelRes = await generateLabel(srShipId);
    let invoiceUrl: string | null = null;
    let invRes: Record<string, unknown> = {};
    try {
      invRes = await generateInvoice(srOrderId);
      invoiceUrl = invRes.invoice_url ? String(invRes.invoice_url) : null;
    } catch {
      invRes = {};
    }

    const pickupRes = await schedulePickup(srShipId);
    const pickupRespObj = (pickupRes.response ?? {}) as Record<string, unknown>;
    const pickupDate = pickupRespObj.pickup_scheduled_date
      ? String(pickupRespObj.pickup_scheduled_date)
      : null;

    const trackingUrl = awbCode ? `https://shiprocket.co/tracking/${awbCode}` : null;

    const { data: shipment, error: shipErr } = await db
      .from("shipments")
      .insert({
        order_id: order.id,
        provider: "shiprocket",
        mode: String(srOrderRes.mode || cfg.shiprocket.mode),
        shipment_type: "forward",
        shiprocket_order_id: srOrderId,
        shiprocket_shipment_id: srShipId,
        awb_code: awbCode,
        courier_id: awbData.courier_company_id ? Number(awbData.courier_company_id) : courierId,
        courier_name: courierName,
        shipping_charges: order.shipping_charge,
        is_cod: order.payment_method === "cod",
        cod_amount: order.payment_method === "cod" ? order.total_amount : 0,
        dg_verified: true,
        label_url: labelRes.label_url ? String(labelRes.label_url) : null,
        invoice_url: invoiceUrl,
        tracking_url: trackingUrl,
        pickup_status: "scheduled",
        pickup_scheduled_date: pickupDate,
        status: "Pickup Scheduled",
        raw_response_json: JSON.stringify({
          order: srOrderRes,
          awb: awbRes,
          label: labelRes,
          invoice: invRes,
          pickup: pickupRes,
        }),
      })
      .select("*")
      .single();

    if (shipErr || !shipment) throw new Error(shipErr?.message || "Shipment save failed");

    await db.from("shipment_tracking_events").insert({
      shipment_id: shipment.id,
      status: "Pickup Scheduled",
      activity: `Shiprocket shipment ${srShipId} created and pickup scheduled for ${pickupDate || "next slot"}.`,
      location: "Malad West, Mumbai",
      event_time: new Date().toISOString(),
    });

    await db
      .from("orders")
      .update({
        order_status: "Pickup Scheduled",
        shipping_status: "pickup_scheduled",
      })
      .eq("id", order.id);

    await db.from("order_status_history").insert({
      order_id: order.id,
      order_status: "Pickup Scheduled",
      payment_status: order.payment_status,
      shipping_status: "pickup_scheduled",
      note: `Shiprocket shipment ${srShipId} created, AWB ${awbCode || "Pending"} (${courierName}), pickup scheduled for ${pickupDate || "next slot"}.`,
      actor: admin.email,
    });

    await dispatchOrderNotification(order, "shipment_created", {
      awb: awbCode || "Pending",
      courier: courierName,
      tracking_url: trackingUrl || "",
    });

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "shiprocket_fulfill",
      entityType: "order",
      entityId: String(order.id),
      details: { awb: awbCode, courier: courierName },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      idempotent_replay: false,
      shiprocket_order_id: shipment.shiprocket_order_id,
      shiprocket_shipment_id: shipment.shiprocket_shipment_id,
      awb_code: shipment.awb_code,
      courier_name: shipment.courier_name,
      label_url: shipment.label_url,
      invoice_url: shipment.invoice_url,
      tracking_url: shipment.tracking_url,
      pickup_scheduled_date: shipment.pickup_scheduled_date,
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Fulfillment failed" },
      { status }
    );
  }
}
