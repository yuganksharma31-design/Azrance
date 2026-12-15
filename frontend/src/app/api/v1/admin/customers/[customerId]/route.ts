import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ customerId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["operations", "support"]);
    const { customerId } = await params;
    const body = await request.json();
    const db = getSupabaseAdmin();

    const { data, error } = await db
      .from("customers")
      .update({
        notes: sanitizeText(body?.notes ?? "", 2000) || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", Number(customerId))
      .select("id, notes")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ detail: "Customer not found" }, { status: 404 });

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "update_customer_notes",
      entityType: "customer",
      entityId: customerId,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(data);
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
