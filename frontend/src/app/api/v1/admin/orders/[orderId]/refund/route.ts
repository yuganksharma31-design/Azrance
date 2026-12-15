import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { processOrderRefund } from "@/lib/commerce/orders";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["operations", "support"]);
    const { orderId } = await params;
    const id = Number(orderId);
    const body = await request.json();

    const amount = Number(body?.amount);
    const reason = sanitizeText(body?.reason || "Admin initiated refund", 500);
    const restock = Boolean(body?.restock_items);

    const refund = await processOrderRefund({
      orderId: id,
      amountInr: amount,
      reason,
      actor: admin.email,
      restockItems: restock,
    });

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "process_refund",
      entityType: "order",
      entityId: String(id),
      details: { amount, refund_id: refund.razorpay_refund_id },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      refund_id: refund.razorpay_refund_id,
      amount: Number(refund.amount),
      status: refund.status,
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Refund failed" },
      { status }
    );
  }
}
