import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();

    const [payRes, evtRes, refRes] = await Promise.all([
      db
        .from("payments")
        .select("*, orders!inner(order_number, refund_status)")
        .order("created_at", { ascending: false })
        .limit(100),
      db
        .from("payment_webhook_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
      db
        .from("refunds")
        .select("*, orders!inner(order_number)")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (payRes.error) throw new Error(payRes.error.message);

    return NextResponse.json({
      payments: (payRes.data ?? []).map((p: Record<string, unknown>) => {
        const ord = Array.isArray(p.orders) ? p.orders[0] : (p.orders as Record<string, unknown>);
        return {
          id: p.id,
          order_id: p.order_id,
          order_number: ord?.order_number ?? "",
          provider: p.provider,
          mode: p.mode,
          razorpay_order_id: p.razorpay_order_id,
          razorpay_payment_id: p.razorpay_payment_id,
          amount: Number(p.amount),
          method: p.method,
          status: p.status,
          refund_status: ord?.refund_status ?? "none",
          failure_reason: p.failure_reason,
          verified_at: p.verified_at,
          created_at: p.created_at,
        };
      }),
      webhook_events: evtRes.data ?? [],
      refunds: (refRes.data ?? []).map((r: Record<string, unknown>) => {
        const ord = Array.isArray(r.orders) ? r.orders[0] : (r.orders as Record<string, unknown>);
        return {
          id: r.id,
          order_id: r.order_id,
          order_number: ord?.order_number ?? "",
          razorpay_refund_id: r.razorpay_refund_id,
          amount: Number(r.amount),
          refund_type: r.refund_type,
          status: r.status,
          reason: r.reason,
          created_at: r.created_at,
        };
      }),
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
