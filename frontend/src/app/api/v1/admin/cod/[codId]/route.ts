import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ codId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["operations"]);
    const { codId } = await params;
    const id = Number(codId);
    const body = await request.json();
    const db = getSupabaseAdmin();

    const { data: rec } = await db.from("cod_reconciliations").select("*").eq("id", id).maybeSingle();
    if (!rec) return NextResponse.json({ detail: "COD record not found" }, { status: 404 });

    const nextStatus = body?.collection_status || rec.collection_status;
    const patch: Record<string, unknown> = {
      collection_status: nextStatus,
      remittance_reference: sanitizeText(body?.remittance_reference) || rec.remittance_reference,
      updated_at: new Date().toISOString(),
    };
    if (body?.remitted_amount !== undefined) {
      patch.remitted_amount = Number(body.remitted_amount);
      patch.remitted_at = new Date().toISOString();
    }

    await db.from("cod_reconciliations").update(patch).eq("id", id);

    if (nextStatus === "collected_by_courier" || nextStatus === "remitted") {
      await db.from("orders").update({ payment_status: "cod_collected" }).eq("id", rec.order_id);
      await db
        .from("payments")
        .update({ status: "cod_collected" })
        .eq("order_id", rec.order_id)
        .eq("provider", "cod");
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "update_cod",
      entityType: "cod",
      entityId: String(id),
      details: body,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ updated: true });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
