import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();

    const { data, error } = await db
      .from("shipments")
      .select("*, orders!inner(order_number), shipment_tracking_events(*)")
      .order("created_at", { ascending: false })
      .limit(150);

    if (error) throw new Error(error.message);

    return NextResponse.json({
      shipments: (data ?? []).map((s: Record<string, unknown>) => {
        const ord = Array.isArray(s.orders) ? s.orders[0] : (s.orders as Record<string, unknown>);
        const events = ((s.shipment_tracking_events as Array<Record<string, unknown>>) ?? []).sort(
          (a, b) => new Date(String(b.event_time)).getTime() - new Date(String(a.event_time)).getTime()
        );
        return {
          id: s.id,
          order_id: s.order_id,
          order_number: ord?.order_number ?? "",
          shipment_type: s.shipment_type,
          shiprocket_order_id: s.shiprocket_order_id,
          shiprocket_shipment_id: s.shiprocket_shipment_id,
          awb_code: s.awb_code,
          courier_name: s.courier_name,
          shipping_charges: Number(s.shipping_charges),
          label_url: s.label_url,
          invoice_url: s.invoice_url,
          tracking_url: s.tracking_url,
          pickup_status: s.pickup_status,
          pickup_scheduled_date: s.pickup_scheduled_date,
          status: s.status,
          ndr_status: s.ndr_status,
          rto_status: s.rto_status,
          tracking_events: events.map((ev) => ({
            status: ev.status,
            activity: ev.activity,
            location: ev.location,
            event_time: ev.event_time,
          })),
        };
      }),
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
