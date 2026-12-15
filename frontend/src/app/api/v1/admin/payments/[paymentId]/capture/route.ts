import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { captureRazorpayPayment } from "@/lib/commerce/razorpay";
import { confirmPrepaidOrder } from "@/lib/commerce/orders";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ paymentId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["operations", "support"]);
    const { paymentId } = await params;
    const id = Number(paymentId);
    const db = getSupabaseAdmin();

    const { data: payment } = await db.from("payments").select("*").eq("id", id).maybeSingle();
    if (!payment || !payment.razorpay_payment_id) {
      return NextResponse.json({ detail: "Razorpay payment not found" }, { status: 404 });
    }
    if (payment.status === "captured") {
      return NextResponse.json({ captured: true, status: "captured" });
    }
    if (payment.status !== "authorized") {
      return NextResponse.json(
        { detail: `Cannot capture payment in status '${payment.status}'` },
        { status: 400 }
      );
    }

    await captureRazorpayPayment(payment.razorpay_payment_id, Number(payment.amount));
    const confirmed = await confirmPrepaidOrder({
      orderId: payment.order_id,
      paymentId: payment.id,
      razorpayPaymentId: payment.razorpay_payment_id,
      razorpaySignature: payment.razorpay_signature,
      method: payment.method,
      actor: `admin_capture:${admin.email}`,
    });

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "capture_payment",
      entityType: "payment",
      entityId: String(payment.id),
      details: { razorpay_payment_id: payment.razorpay_payment_id },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      captured: true,
      order_number: confirmed.order_number,
      payment_status: confirmed.payment_status,
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Capture failed" },
      { status }
    );
  }
}
