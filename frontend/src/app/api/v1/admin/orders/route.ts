import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();
    const params = request.nextUrl.searchParams;
    const statusFilter = params.get("status_filter")?.trim() || "";
    const q = params.get("q")?.trim().toLowerCase() || "";
    const dateFrom = params.get("date_from")?.trim() || "";
    const dateTo = params.get("date_to")?.trim() || "";
    const paymentMethod = params.get("payment_method")?.trim() || "";

    let query = db
      .from("orders")
      .select(`
        *,
        order_items (id, product_name, variant_label, quantity, sku, unit_price, line_total),
        payments (id, razorpay_order_id, razorpay_payment_id, status, method, amount),
        shipments (id, awb_code, courier_name, tracking_url, label_url, invoice_url, shiprocket_order_id, shiprocket_shipment_id, pickup_status, pickup_scheduled_date, status, shipment_type)
      `)
      .order("created_at", { ascending: false })
      .limit(250);

    if (statusFilter) query = query.eq("order_status", statusFilter);
    if (paymentMethod) query = query.eq("payment_method", paymentMethod);
    if (dateFrom) query = query.gte("created_at", `${dateFrom}T00:00:00Z`);
    if (dateTo) query = query.lte("created_at", `${dateTo}T23:59:59Z`);

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    let rows = data ?? [];
    if (q) {
      rows = rows.filter(
        (o) =>
          String(o.order_number || "").toLowerCase().includes(q) ||
          String(o.customer_name || "").toLowerCase().includes(q) ||
          String(o.customer_email || "").toLowerCase().includes(q) ||
          String(o.customer_phone || "").toLowerCase().includes(q)
      );
    }

    return NextResponse.json({
      orders: rows.map((o: Record<string, unknown>) => {
        const items = (o.order_items as Array<Record<string, unknown>>) ?? [];
        const payments = (o.payments as Array<Record<string, unknown>>) ?? [];
        const shipments = (o.shipments as Array<Record<string, unknown>>) ?? [];
        const lastPay = payments[payments.length - 1];
        const lastShip = shipments[shipments.length - 1];
        return {
          id: o.id,
          order_number: o.order_number,
          customer_name: o.customer_name,
          customer_email: o.customer_email,
          customer_phone: o.customer_phone,
          shipping_city: o.shipping_city,
          shipping_state: o.shipping_state,
          shipping_pincode: o.shipping_pincode,
          subtotal: Number(o.subtotal),
          discount_amount: Number(o.discount_amount),
          shipping_charge: Number(o.shipping_charge),
          cod_fee: Number(o.cod_fee),
          total_amount: Number(o.total_amount),
          payment_method: o.payment_method,
          order_status: o.order_status,
          payment_status: o.payment_status,
          shipping_status: o.shipping_status,
          refund_status: o.refund_status,
          risk_level: o.risk_level ?? "low",
          risk_flags: o.risk_flags_json ? JSON.parse(String(o.risk_flags_json)) : [],
          created_at: o.created_at,
          items: items.map((i) => ({
            id: i.id,
            name: i.product_name,
            variant_label: i.variant_label,
            qty: i.quantity,
            sku: i.sku,
            unit_price: Number(i.unit_price),
            line_total: Number(i.line_total),
          })),
          total_quantity: items.reduce((s, i) => s + Number(i.quantity || 0), 0),
          razorpay_order_id: lastPay?.razorpay_order_id ?? null,
          razorpay_payment_id: lastPay?.razorpay_payment_id ?? null,
          awb_code: lastShip?.awb_code ?? null,
          courier_name: lastShip?.courier_name ?? o.selected_courier_name ?? null,
          tracking_url: lastShip?.tracking_url ?? null,
          label_url: lastShip?.label_url ?? null,
          invoice_url: lastShip?.invoice_url ?? null,
          shiprocket_order_id: lastShip?.shiprocket_order_id ?? null,
          shiprocket_shipment_id: lastShip?.shiprocket_shipment_id ?? null,
          pickup_status: lastShip?.pickup_status ?? null,
        };
      }),
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
