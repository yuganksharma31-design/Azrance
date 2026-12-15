import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireCustomer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const customer = await requireCustomer(request);
    const db = getSupabaseAdmin();

    const { data: orders, error } = await db
      .from("orders")
      .select("*, order_items(quantity), shipments(awb_code)")
      .eq("customer_id", customer.customerId)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);

    return NextResponse.json({
      orders: (orders ?? []).map((o) => {
        const items = (o.order_items ?? []) as Array<{ quantity: number }>;
        const ships = (o.shipments ?? []) as Array<{ awb_code: string | null }>;
        return {
          order_number: o.order_number,
          order_status: o.order_status,
          payment_status: o.payment_status,
          shipping_status: o.shipping_status,
          payment_method: o.payment_method,
          total_amount: Number(o.total_amount),
          created_at: o.created_at,
          items_count: items.reduce((s, i) => s + Number(i.quantity || 0), 0),
          awb_code: ships[0]?.awb_code ?? null,
        };
      }),
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 401;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Unauthorized" },
      { status }
    );
  }
}
