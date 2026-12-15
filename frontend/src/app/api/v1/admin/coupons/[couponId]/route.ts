import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ couponId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    await requireAdmin(request, ["operations"]);
    const { couponId } = await params;
    const body = await request.json();
    const db = getSupabaseAdmin();

    const { data, error } = await db
      .from("coupons")
      .update({
        ...(body.is_active !== undefined ? { is_active: Boolean(body.is_active) } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", Number(couponId))
      .select("*")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ detail: "Coupon not found" }, { status: 404 });
    return NextResponse.json(data);
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    await requireAdmin(request, ["operations"]);
    const { couponId } = await params;
    const db = getSupabaseAdmin();
    await db.from("coupons").delete().eq("id", Number(couponId));
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
