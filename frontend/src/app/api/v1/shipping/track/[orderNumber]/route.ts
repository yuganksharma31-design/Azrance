import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { trackByAwb } from "@/lib/commerce/shiprocket";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderNumber: string }> };

export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const { orderNumber } = await params;
    const db = getSupabaseAdmin();

    const { data: order } = await db
      .from("orders")
      .select("id, order_number, shipping_status, estimated_delivery_date, shipments(*, shipment_tracking_events(*))")
      .eq("order_number", orderNumber)
      .maybeSingle();

    if (!order) {
      return NextResponse.json({ detail: "Order not found" }, { status: 404 });
    }

    const shipments = ((order.shipments ?? []) as Array<Record<string, unknown>>).sort(
      (a, b) => Number(a.id) - Number(b.id)
    );
    if (shipments.length === 0) {
      return NextResponse.json({
        order_number: order.order_number,
        shipping_status: order.shipping_status,
        estimated_delivery_date: order.estimated_delivery_date,
        shipment: null,
        events: [],
      });
    }

    const shipment = shipments[shipments.length - 1];
    let events = ((shipment.shipment_tracking_events ?? []) as Array<Record<string, unknown>>).sort(
      (a, b) => new Date(String(b.event_time)).getTime() - new Date(String(a.event_time)).getTime()
    );

    if (shipment.awb_code) {
      try {
        const live = await trackByAwb(String(shipment.awb_code));
        const td = (live.tracking_data ?? {}) as Record<string, unknown>;
        if (td.track_url && td.track_url !== shipment.tracking_url) {
          await db
            .from("shipments")
            .update({ tracking_url: String(td.track_url) })
            .eq("id", Number(shipment.id));
          shipment.tracking_url = String(td.track_url);
        }

        const activities = (td.shipment_track_activities ?? []) as Array<Record<string, unknown>>;
        if (activities.length > 0 && events.length === 0) {
          const toInsert = activities.map((act) => ({
            shipment_id: Number(shipment.id),
            status: String(act.status || "In Transit"),
            activity: String(act.activity || "Transit update"),
            location: act.location ? String(act.location) : null,
            event_time: act.date ? new Date(String(act.date).replace(" ", "T") + "Z").toISOString() : new Date().toISOString(),
          }));
          const { data: inserted } = await db
            .from("shipment_tracking_events")
            .insert(toInsert)
            .select("*");
          if (inserted) events = inserted;
        }
      } catch (trackErr) {
        console.warn("Live tracking refresh warning:", trackErr);
      }
    }

    return NextResponse.json({
      order_number: order.order_number,
      shipping_status: order.shipping_status,
      estimated_delivery_date: order.estimated_delivery_date,
      shipment: {
        shiprocket_order_id: shipment.shiprocket_order_id,
        shiprocket_shipment_id: shipment.shiprocket_shipment_id,
        awb_code: shipment.awb_code,
        courier_name: shipment.courier_name,
        status: shipment.status,
        pickup_status: shipment.pickup_status,
        tracking_url: shipment.tracking_url,
        label_url: shipment.label_url,
        invoice_url: shipment.invoice_url,
        pickup_scheduled_date: shipment.pickup_scheduled_date,
        rto_status: shipment.rto_status,
      },
      events: events.map((ev) => ({
        status: ev.status,
        activity: ev.activity,
        location: ev.location,
        event_time: ev.event_time,
      })),
    });
  } catch (err) {
    console.error("GET /api/v1/shipping/track/[orderNumber] failed:", err);
    return NextResponse.json({ detail: "Tracking lookup failed" }, { status: 500 });
  }
}
