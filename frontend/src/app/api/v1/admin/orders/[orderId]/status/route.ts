import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { cancelOrder } from "@/lib/commerce/orders";
import { dispatchOrderNotification } from "@/lib/commerce/notifications";
import { canTransitionOrderStatus, sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["operations", "fulfillment", "support"]);
    const { orderId } = await params;
    const id = Number(orderId);
    const body = await request.json();
    const newStatus = String(body?.order_status || "").trim();
    const note = sanitizeText(body?.note || "", 500);

    if (!newStatus) {
      return NextResponse.json({ detail: "order_status is required" }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    const { data: order } = await db.from("orders").select("*").eq("id", id).maybeSingle();
    if (!order) {
      return NextResponse.json({ detail: "Order not found" }, { status: 404 });
    }

    if (!canTransitionOrderStatus(order.order_status, newStatus)) {
      return NextResponse.json(
        {
          detail: `Invalid status transition from '${order.order_status}' to '${newStatus}'`,
        },
        { status: 400 }
      );
    }

    if (newStatus === "Cancelled") {
      await cancelOrder({
        orderId: id,
        reason: note || "Cancelled by admin",
        actor: admin.email,
      });
    } else {
      let nextShippingStatus = order.shipping_status;
      if (newStatus === "Delivered") nextShippingStatus = "delivered";
      else if (newStatus === "Out for Delivery") nextShippingStatus = "out_for_delivery";
      else if (newStatus === "Shipped") nextShippingStatus = "shipped";
      else if (newStatus === "In Transit") nextShippingStatus = "in_transit";

      const patch: Record<string, unknown> = {
        order_status: newStatus,
        shipping_status: nextShippingStatus,
        updated_at: new Date().toISOString(),
      };
      if (newStatus === "Delivered") patch.delivered_at = new Date().toISOString();

      const res = await db.from("orders").update(patch).eq("id", id);
      if (res.error && /column .* does not exist/i.test(res.error.message)) {
        await db
          .from("orders")
          .update({ order_status: newStatus, shipping_status: nextShippingStatus })
          .eq("id", id);
      }

      await db.from("order_status_history").insert({
        order_id: id,
        order_status: newStatus,
        payment_status: order.payment_status,
        shipping_status: nextShippingStatus,
        note: note || `Status updated to ${newStatus}`,
        actor: admin.email,
      });

      if (newStatus === "Processing") {
        await dispatchOrderNotification({ ...order, order_status: newStatus }, "order_processing");
      } else if (newStatus === "Delivered") {
        await dispatchOrderNotification({ ...order, order_status: newStatus }, "delivered");
      } else if (newStatus === "Out for Delivery") {
        await dispatchOrderNotification({ ...order, order_status: newStatus }, "out_for_delivery");
      }
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "update_order_status",
      entityType: "order",
      entityId: String(id),
      details: { previous_status: order.order_status, new_status: newStatus, note },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ order_number: order.order_number, order_status: newStatus });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to update order status" },
      { status }
    );
  }
}
