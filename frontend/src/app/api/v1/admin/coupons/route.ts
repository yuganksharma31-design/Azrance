import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("coupons")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);

    return NextResponse.json({
      coupons: (data ?? []).map((c) => ({
        ...c,
        discount_value: Number(c.discount_value),
        min_order_amount: Number(c.min_order_amount),
        max_discount_amount: c.max_discount_amount != null ? Number(c.max_discount_amount) : null,
      })),
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request, ["operations"]);
    const body = await request.json();
    const code = sanitizeText(body?.code, 64).toUpperCase().replace(/\s+/g, "");
    if (!code) return NextResponse.json({ detail: "Coupon code is required" }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("coupons")
      .insert({
        code,
        description: sanitizeText(body?.description, 255) || null,
        discount_type: body?.discount_type === "fixed" ? "fixed" : "percentage",
        discount_value: Number(body?.discount_value ?? 10),
        min_order_amount: Number(body?.min_order_amount ?? 0),
        max_discount_amount: body?.max_discount_amount ? Number(body.max_discount_amount) : null,
        usage_limit: body?.usage_limit ? Number(body.usage_limit) : null,
        starts_at: body?.starts_at || null,
        expires_at: body?.expires_at || null,
        is_active: true,
      })
      .select("id, code")
      .single();

    if (error) throw new Error(error.message);

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "create_coupon",
      entityType: "coupon",
      entityId: String(data.id),
      details: { code: data.code },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
