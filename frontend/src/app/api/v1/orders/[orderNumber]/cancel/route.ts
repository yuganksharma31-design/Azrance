import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getOptionalCustomer } from "@/lib/auth/session";
import { cancelOrder } from "@/lib/commerce/orders";
import { cleanEmail, sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderNumber: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const { orderNumber } = await params;
    const emailParam = request.nextUrl.searchParams.get("email") || "";
    const reasonParam = request.nextUrl.searchParams.get("reason") || "Cancelled by customer";

    let bodyEmail = "";
    let bodyReason = "";
    try {
      const body = await request.json();
      bodyEmail = String(body?.email || "");
      bodyReason = String(body?.reason || "");
    } catch {
      // query params also supported
    }

    const email = cleanEmail(bodyEmail || emailParam);
    const reason = sanitizeText(bodyReason || reasonParam, 500) || "Cancelled by customer";

    const db = getSupabaseAdmin();
    const { data: order } = await db
      .from("orders")
      .select("id, order_number, customer_id, customer_email, shipping_status")
      .eq("order_number", orderNumber)
      .maybeSingle();

    if (!order) {
      return NextResponse.json({ detail: "Order not found" }, { status: 404 });
    }

    const customer = await getOptionalCustomer(request);
    const emailMatches = email && order.customer_email.toLowerCase() === email;
    const ownerMatches = customer && order.customer_id === customer.customerId;
    if (!emailMatches && !ownerMatches) {
      return NextResponse.json({ detail: "Email or session verification failed" }, { status: 403 });
    }

    if (["shipped", "in_transit", "out_for_delivery", "delivered"].includes(order.shipping_status)) {
      return NextResponse.json(
        { detail: "Order has already shipped and cannot be cancelled directly" },
        { status: 400 }
      );
    }

    const updated = await cancelOrder({ orderId: order.id, reason, actor: "customer" });
    return NextResponse.json({
      cancelled: true,
      order_number: updated.order_number,
      order_status: updated.order_status,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Cancellation failed" },
      { status: 400 }
    );
  }
}
