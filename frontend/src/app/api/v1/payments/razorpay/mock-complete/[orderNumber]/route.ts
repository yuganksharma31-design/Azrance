import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { generateMockRazorpaySignature, getRazorpayMode } from "@/lib/commerce/razorpay";
import { confirmPrepaidOrder } from "@/lib/commerce/orders";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderNumber: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  if (getRazorpayMode() !== "mock") {
    return NextResponse.json(
      { detail: "Mock payment endpoint is disabled outside mock mode" },
      { status: 403 }
    );
  }

  const { orderNumber } = await params;
  const method = request.nextUrl.searchParams.get("method") || "upi";
  const db = getSupabaseAdmin();

  const { data: order } = await db
    .from("orders")
    .select("*, payments(*)")
    .eq("order_number", orderNumber)
    .maybeSingle();

  const payments = ((order?.payments ?? []) as Array<Record<string, unknown>>).sort(
    (a, b) => Number(a.id) - Number(b.id)
  );
  if (!order || payments.length === 0) {
    return NextResponse.json({ detail: "Order or payment not found" }, { status: 404 });
  }

  const payment = payments[payments.length - 1];
  const payId = `pay_mock_${crypto.randomBytes(6).toString("hex")}`;
  const sig = generateMockRazorpaySignature(String(payment.razorpay_order_id), payId);

  const confirmed = await confirmPrepaidOrder({
    orderId: order.id,
    paymentId: Number(payment.id),
    razorpayPaymentId: payId,
    razorpaySignature: sig,
    method,
    actor: "mock_razorpay_checkout",
  });

  return NextResponse.json({
    verified: true,
    mode: "mock",
    razorpay_payment_id: payId,
    order_status: confirmed.order_status,
    payment_status: confirmed.payment_status,
  });
}
