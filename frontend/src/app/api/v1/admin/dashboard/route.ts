import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();

    const [ordersRes, orderItemsRes, invRes, paymentsRes, shipmentsRes, cartsRes, customersRes] =
      await Promise.all([
        db.from("orders").select("*").order("created_at", { ascending: false }),
        db.from("order_items").select("product_name, quantity, line_total, order_id"),
        db
          .from("inventory")
          .select("variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold, product_variants!inner(sku, size_label, products!inner(name))"),
        db.from("payments").select("status, amount, provider, method"),
        db.from("shipments").select("status, rto_status"),
        db
          .from("carts")
          .select("id, updated_at, customer_email, cart_items(id)")
          .eq("is_active", true),
        db.from("customers").select("id"),
      ]);

    const orders = ordersRes.data ?? [];
    const validOrders = orders.filter(
      (o) => !["Cancelled", "Payment Failed"].includes(String(o.order_status))
    );
    const totalRevenue = validOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const totalOrders = orders.length;
    const pendingOrders = orders.filter((o) =>
      ["Pending Payment", "Authorized", "Confirmed", "Processing", "Ready to Ship"].includes(
        String(o.order_status)
      )
    ).length;
    const deliveredOrders = orders.filter((o) => o.order_status === "Delivered").length;
    const aov = validOrders.length > 0 ? totalRevenue / validOrders.length : 0;

    // COD vs Prepaid breakdown
    const codOrders = validOrders.filter((o) => o.payment_method === "cod");
    const prepaidOrders = validOrders.filter((o) => o.payment_method === "razorpay");
    const codRevenue = codOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const prepaidRevenue = prepaidOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);

    // Repeat customer metrics
    const ordersByEmail = new Map<string, number>();
    for (const o of validOrders) {
      const em = String(o.customer_email || "").toLowerCase();
      if (em) ordersByEmail.set(em, (ordersByEmail.get(em) ?? 0) + 1);
    }
    const uniqueBuyingCustomers = ordersByEmail.size;
    const repeatCustomersCount = Array.from(ordersByEmail.values()).filter((c) => c >= 2).length;
    const repeatRate =
      uniqueBuyingCustomers > 0
        ? Math.round((repeatCustomersCount / uniqueBuyingCustomers) * 1000) / 10
        : 0;

    // 14-day daily sales chart
    const today = new Date();
    const chartMap = new Map<string, { date: string; revenue: number; orders: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86400_000);
      const key = d.toISOString().slice(0, 10);
      chartMap.set(key, { date: key, revenue: 0, orders: 0 });
    }
    for (const o of validOrders) {
      const key = String(o.created_at || "").slice(0, 10);
      const bucket = chartMap.get(key);
      if (bucket) {
        bucket.revenue = Math.round((bucket.revenue + Number(o.total_amount || 0)) * 100) / 100;
        bucket.orders += 1;
      }
    }

    // Low stock alerts
    const lowStockAlerts = (invRes.data ?? [])
      .map((row: Record<string, unknown>) => {
        const v = Array.isArray(row.product_variants) ? row.product_variants[0] : (row.product_variants as Record<string, unknown>);
        const p = v && (Array.isArray(v.products) ? v.products[0] : (v.products as Record<string, unknown>));
        const avail = Math.max(0, Number(row.quantity_on_hand ?? 0) - Number(row.quantity_reserved ?? 0));
        const thresh = Number(row.low_stock_threshold ?? 10);
        return {
          variant_id: Number(row.variant_id),
          sku: String(v?.sku ?? ""),
          product_name: String(p?.name ?? ""),
          size_label: String(v?.size_label ?? ""),
          available: avail,
          threshold: thresh,
        };
      })
      .filter((al) => al.available <= al.threshold);

    // Top-selling fragrances
    const validOrderIds = new Set(validOrders.map((o) => o.id));
    const itemStats = new Map<string, { units: number; rev: number }>();
    for (const it of orderItemsRes.data ?? []) {
      if (!validOrderIds.has(it.order_id)) continue;
      const cur = itemStats.get(it.product_name) ?? { units: 0, rev: 0 };
      cur.units += Number(it.quantity || 0);
      cur.rev += Number(it.line_total || 0);
      itemStats.set(it.product_name, cur);
    }
    const bestSelling = Array.from(itemStats.entries())
      .map(([product_name, st]) => ({
        product_name,
        units_sold: st.units,
        revenue: Math.round(st.rev * 100) / 100,
      }))
      .sort((a, b) => b.units_sold - a.units_sold)
      .slice(0, 5);

    const payments = paymentsRes.data ?? [];
    const shipments = shipmentsRes.data ?? [];

    // Abandoned carts (carts with items untouched for > 60 minutes)
    const oneHourAgo = Date.now() - 60 * 60_000;
    const abandonedCartsCount = (cartsRes.data ?? []).filter((c: Record<string, unknown>) => {
      const items = (c.cart_items as Array<unknown>) ?? [];
      return items.length > 0 && new Date(String(c.updated_at)).getTime() < oneHourAgo;
    }).length;

    return NextResponse.json({
      metrics: {
        total_revenue: Math.round(totalRevenue * 100) / 100,
        total_orders: totalOrders,
        pending_orders: pendingOrders,
        delivered_orders: deliveredOrders,
        average_order_value: Math.round(aov * 100) / 100,
        total_customers: (customersRes.data ?? []).length,
        repeat_customers_count: repeatCustomersCount,
        repeat_customer_rate: repeatRate,
        abandoned_carts_count: abandonedCartsCount,
      },
      channel_breakdown: {
        cod_orders: codOrders.length,
        cod_revenue: Math.round(codRevenue * 100) / 100,
        prepaid_orders: prepaidOrders.length,
        prepaid_revenue: Math.round(prepaidRevenue * 100) / 100,
      },
      sales_chart: Array.from(chartMap.values()),
      payment_summary: {
        captured_count: payments.filter((p) => p.status === "captured").length,
        captured_amount: Math.round(
          payments
            .filter((p) => p.status === "captured")
            .reduce((s, p) => s + Number(p.amount || 0), 0) * 100
        ) / 100,
        failed_count: payments.filter((p) => p.status === "failed").length,
        cod_pending_count: payments.filter((p) => p.status === "cod_pending").length,
        cod_pending_amount: Math.round(
          payments
            .filter((p) => p.status === "cod_pending")
            .reduce((s, p) => s + Number(p.amount || 0), 0) * 100
        ) / 100,
      },
      shipping_summary: {
        total_shipments: shipments.length,
        in_transit: shipments.filter((s) => {
          const st = String(s.status || "").toLowerCase();
          return st.includes("transit") || st.includes("shipped");
        }).length,
        delivered: shipments.filter((s) => String(s.status || "").toLowerCase() === "delivered").length,
        rto: shipments.filter(
          (s) => s.rto_status != null || String(s.status || "").toLowerCase().includes("rto")
        ).length,
      },
      best_selling_perfumes: bestSelling,
      inventory_alerts: lowStockAlerts,
      recent_orders: orders.slice(0, 10).map((o) => ({
        id: o.id,
        order_number: o.order_number,
        customer_name: o.customer_name,
        total_amount: Number(o.total_amount),
        order_status: o.order_status,
        payment_status: o.payment_status,
        shipping_status: o.shipping_status,
        payment_method: o.payment_method,
        created_at: o.created_at,
      })),
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Dashboard error" },
      { status }
    );
  }
}
