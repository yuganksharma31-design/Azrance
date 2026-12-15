import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderId: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    await requireAdmin(request);
    const { orderId } = await params;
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
      .eq("id", Number(orderId))
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!order) return NextResponse.json({ detail: "Order not found" }, { status: 404 });

    return NextResponse.json({ order });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
