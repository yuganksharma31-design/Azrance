import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();

    const { data, error } = await db
      .from("cod_reconciliations")
      .select("*, orders!inner(order_number, customer_name, order_status)")
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);

    return NextResponse.json({
      cod_records: (data ?? []).map((c: Record<string, unknown>) => {
        const ord = Array.isArray(c.orders) ? c.orders[0] : (c.orders as Record<string, unknown>);
        return {
          id: c.id,
          order_id: c.order_id,
          order_number: ord?.order_number ?? "",
          customer_name: ord?.customer_name ?? "",
          order_status: ord?.order_status ?? "",
          cod_amount: Number(c.cod_amount),
          collection_status: c.collection_status,
          remittance_reference: c.remittance_reference,
          remitted_amount: Number(c.remitted_amount),
          remitted_at: c.remitted_at,
        };
      }),
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
