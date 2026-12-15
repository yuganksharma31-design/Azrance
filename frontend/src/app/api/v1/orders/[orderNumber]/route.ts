import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getOptionalCustomer } from "@/lib/auth/session";
import { cleanEmail } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderNumber: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    const { orderNumber } = await params;
    const emailParam = request.nextUrl.searchParams.get("email");
    const db = getSupabaseAdmin();

    const { data: order, error } = await db
      .from("orders")
      .select(`
        *,
        order_items (*),
        payments (*),
        shipments (*, shipment_tracking_events (*)),
        order_status_history (*),
        returns (*),
        refunds (*)
      `)
      .eq("order_number", orderNumber)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!order) {
      return NextResponse.json({ detail: "Order not found" }, { status: 404 });
    }

    if (emailParam && order.customer_email.toLowerCase() !== cleanEmail(emailParam)) {
      return NextResponse.json({ detail: "Email does not match this order" }, { status: 403 });
    }

    // If user is authenticated as a different customer without matching email param, verify ownership
    const customer = await getOptionalCustomer(request);
    if (customer && order.customer_id && order.customer_id !== customer.customerId && emailParam) {
      return NextResponse.json({ detail: "Access denied" }, { status: 403 });
    }

    const items = (order.order_items ?? []) as Array<Record<string, unknown>>;
    const payments = (order.payments ?? []) as Array<Record<string, unknown>>;
    const shipments = ((order.shipments ?? []) as Array<Record<string, unknown>>).sort(
      (a, b) => Number(a.id) - Number(b.id)
    );
    const history = ((order.order_status_history ?? []) as Array<Record<string, unknown>>).sort(
      (a, b) => new Date(String(a.created_at)).getTime() - new Date(String(b.created_at)).getTime()
    );
    const returns = (order.returns ?? []) as Array<Record<string, unknown>>;
    const refunds = (order.refunds ?? []) as Array<Record<string, unknown>>;

    return NextResponse.json({
      order: {
        id: order.id,
        order_number: order.order_number,
        order_status: order.order_status,
        payment_status: order.payment_status,
        shipping_status: order.shipping_status,
        refund_status: order.refund_status,
        payment_method: order.payment_method,
        customer_name: order.customer_name,
        customer_email: order.customer_email,
        customer_phone: order.customer_phone,
        shipping_address: {
          house_building: order.shipping_house_building,
          street: order.shipping_street,
          landmark: order.shipping_landmark,
          city: order.shipping_city,
          state: order.shipping_state,
          pincode: order.shipping_pincode,
          country: order.shipping_country,
        },
        subtotal: Number(order.subtotal),
        discount_amount: Number(order.discount_amount),
        coupon_code: order.coupon_code,
        tax_amount: Number(order.tax_amount),
        shipping_charge: Number(order.shipping_charge),
        cod_fee: Number(order.cod_fee),
        total_amount: Number(order.total_amount),
        selected_courier_name: order.selected_courier_name,
        estimated_delivery_date: order.estimated_delivery_date,
        created_at: order.created_at,
        items: items.map((i) => ({
          id: i.id,
          product_name: i.product_name,
          variant_label: i.variant_label,
          sku: i.sku,
          image_url: i.image_url,
          unit_price: Number(i.unit_price),
          quantity: i.quantity,
          line_total: Number(i.line_total),
          is_returnable: i.is_returnable,
        })),
        payments: payments.map((p) => ({
          provider: p.provider,
          mode: p.mode,
          razorpay_order_id: p.razorpay_order_id,
          razorpay_payment_id: p.razorpay_payment_id,
          method: p.method,
          amount: Number(p.amount),
          status: p.status,
        })),
        shipments: shipments.map((s) => ({
          shipment_type: s.shipment_type,
          shiprocket_order_id: s.shiprocket_order_id,
          shiprocket_shipment_id: s.shiprocket_shipment_id,
          courier_name: s.courier_name,
          awb_code: s.awb_code,
          status: s.status,
          pickup_status: s.pickup_status,
          tracking_url: s.tracking_url,
          label_url: s.label_url,
          invoice_url: s.invoice_url,
          pickup_scheduled_date: s.pickup_scheduled_date,
          rto_status: s.rto_status,
          events: ((s.shipment_tracking_events ?? []) as Array<Record<string, unknown>>)
            .sort((a, b) => new Date(String(b.event_time)).getTime() - new Date(String(a.event_time)).getTime())
            .map((ev) => ({
              status: ev.status,
              activity: ev.activity,
              location: ev.location,
              event_time: ev.event_time,
            })),
        })),
        timeline: history.map((h) => ({
          order_status: h.order_status,
          payment_status: h.payment_status,
          shipping_status: h.shipping_status,
          note: h.note,
          actor: h.actor,
          created_at: h.created_at,
        })),
        returns: returns.map((r) => ({
          rma_number: r.rma_number,
          status: r.status,
          reason: r.reason,
          inspection_status: r.inspection_status,
        })),
        refunds: refunds.map((rf) => ({
          razorpay_refund_id: rf.razorpay_refund_id,
          amount: Number(rf.amount),
          refund_type: rf.refund_type,
          status: rf.status,
        })),
      },
    });
  } catch (err) {
    console.error("GET /api/v1/orders/[orderNumber] failed:", err);
    return NextResponse.json({ detail: "Unable to load order" }, { status: 500 });
  }
}
