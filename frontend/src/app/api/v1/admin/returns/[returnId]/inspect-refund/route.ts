import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { processOrderRefund } from "@/lib/commerce/orders";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ returnId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["operations", "support"]);
    const { returnId } = await params;
    const id = Number(returnId);
    const body = await request.json();
    const db = getSupabaseAdmin();

    const { data: ret } = await db.from("returns").select("*").eq("id", id).maybeSingle();
    if (!ret) return NextResponse.json({ detail: "Return request not found" }, { status: 404 });

    const { data: order } = await db.from("orders").select("*").eq("id", ret.order_id).maybeSingle();
    if (!order) return NextResponse.json({ detail: "Order not found" }, { status: 404 });

    const passed = body?.passed !== undefined ? Boolean(body.passed) : true;
    const notes = sanitizeText(body?.notes || "", 500);

    if (!passed) {
      await db
        .from("returns")
        .update({
          inspection_notes: notes,
          inspection_status: "failed",
          status: "Inspection Failed",
        })
        .eq("id", id);
      return NextResponse.json({ rma_number: ret.rma_number, status: "Inspection Failed" });
    }

    await db.from("returns").update({ inspection_notes: notes }).eq("id", id);

    const amount = Number(body?.amount ?? order.total_amount);
    const refund = await processOrderRefund({
      orderId: order.id,
      amountInr: amount,
      reason: `Return ${ret.rma_number} inspection passed`,
      actor: admin.email,
      returnId: ret.id,
      restockItems: body?.restock_items !== undefined ? Boolean(body.restock_items) : true,
    });

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "inspect_refund_return",
      entityType: "return",
      entityId: String(id),
      details: { rma_number: ret.rma_number, refund_id: refund.razorpay_refund_id },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      rma_number: ret.rma_number,
      status: "Refunded",
      refund_id: refund.razorpay_refund_id,
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
