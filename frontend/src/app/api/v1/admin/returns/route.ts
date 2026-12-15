import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();

    const { data, error } = await db
      .from("returns")
      .select("*, orders!inner(order_number, total_amount, customer_name, customer_email)")
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);

    return NextResponse.json({
      returns: (data ?? []).map((r: Record<string, unknown>) => {
        const ord = Array.isArray(r.orders) ? r.orders[0] : (r.orders as Record<string, unknown>);
        return {
          id: r.id,
          rma_number: r.rma_number,
          order_id: r.order_id,
          order_number: ord?.order_number ?? "",
          order_total: Number(ord?.total_amount ?? 0),
          customer_name: ord?.customer_name ?? "",
          customer_email: ord?.customer_email ?? "",
          reason: r.reason,
          status: r.status,
          inspection_status: r.inspection_status,
          eligibility_verified: r.eligibility_verified,
          created_at: r.created_at,
        };
      }),
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
