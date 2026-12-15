import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { cancelShipment } from "@/lib/commerce/shiprocket";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["operations", "fulfillment"]);
    const { orderId } = await params;
    const id = Number(orderId);
    const db = getSupabaseAdmin();

    const { data: order } = await db
      .from("orders")
      .select("id, order_number, order_status, payment_status, shipments(*)")
      .eq("id", id)
      .maybeSingle();

    const shipments = ((order?.shipments ?? []) as Array<Record<string, unknown>>).sort(
      (a, b) => Number(a.id) - Number(b.id)
    );
    if (!order || shipments.length === 0) {
      return NextResponse.json({ detail: "Shipment not found" }, { status: 404 });
    }

    const shipment = shipments[shipments.length - 1];
    if (shipment.awb_code) {
      await cancelShipment([String(shipment.awb_code)]);
    }

    await db
      .from("shipments")
      .update({ status: "Cancelled", updated_at: new Date().toISOString() })
      .eq("id", Number(shipment.id));

    await db
      .from("orders")
      .update({ shipping_status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", order.id);

    await db.from("order_status_history").insert({
      order_id: order.id,
      order_status: order.order_status,
      payment_status: order.payment_status,
      shipping_status: "cancelled",
      note: `Shipment ${shipment.awb_code || shipment.shiprocket_shipment_id} cancelled on Shiprocket.`,
      actor: admin.email,
    });

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "cancel_shipment",
      entityType: "shipment",
      entityId: String(shipment.id),
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ cancelled: true, awb_code: shipment.awb_code });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Shipment cancellation failed" },
      { status }
    );
  }
}
