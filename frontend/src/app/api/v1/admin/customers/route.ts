import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();
    const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() || "";

    const [custRes, ordRes, addrRes] = await Promise.all([
      db.from("customers").select("*").order("created_at", { ascending: false }),
      db
        .from("orders")
        .select("id, customer_id, order_number, total_amount, order_status, payment_method, created_at"),
      db.from("customer_addresses").select("*"),
    ]);

    if (custRes.error) throw new Error(custRes.error.message);

    const ordersByCust = new Map<number, Array<Record<string, unknown>>>();
    for (const o of ordRes.data ?? []) {
      if (!o.customer_id) continue;
      const arr = ordersByCust.get(o.customer_id) ?? [];
      arr.push(o);
      ordersByCust.set(o.customer_id, arr);
    }

    const addrsByCust = new Map<number, Array<Record<string, unknown>>>();
    for (const a of addrRes.data ?? []) {
      const arr = addrsByCust.get(a.customer_id) ?? [];
      arr.push(a);
      addrsByCust.set(a.customer_id, arr);
    }

    let customers = (custRes.data ?? []).map((c: Record<string, unknown>) => {
      const custOrders = ordersByCust.get(Number(c.id)) ?? [];
      const validOrders = custOrders.filter(
        (o) => !["Cancelled", "Payment Failed"].includes(String(o.order_status))
      );
      const totalSpent = validOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
      const orderCount = validOrders.length;
      const segment =
        totalSpent >= 3000 || orderCount >= 3
          ? "VIP"
          : orderCount >= 2
          ? "Repeat"
          : orderCount === 1
          ? "Active"
          : "Prospect";

      return {
        id: c.id,
        email: c.email,
        full_name: c.full_name,
        phone: c.phone,
        whatsapp_opt_in: c.whatsapp_opt_in,
        marketing_opt_in: c.marketing_opt_in,
        notes: c.notes,
        created_at: c.created_at,
        order_count: orderCount,
        total_spent: Math.round(totalSpent * 100) / 100,
        is_repeat: orderCount >= 2,
        segment,
        addresses: addrsByCust.get(Number(c.id)) ?? [],
        recent_orders: custOrders.slice(0, 5),
      };
    });

    if (q) {
      customers = customers.filter(
        (c) =>
          String(c.full_name || "").toLowerCase().includes(q) ||
          String(c.email || "").toLowerCase().includes(q) ||
          String(c.phone || "").toLowerCase().includes(q)
      );
    }

    return NextResponse.json({ customers });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
