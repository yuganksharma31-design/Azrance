import { NextRequest, NextResponse } from "next/server";
import { initiateReturn } from "@/lib/commerce/orders";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const ret = await initiateReturn({
      orderNumber: String(body?.order_number || "").trim(),
      email: String(body?.email || ""),
      reason: String(body?.reason || ""),
      items: Array.isArray(body?.items) ? body.items : [],
    });

    return NextResponse.json({
      rma_number: ret.rma_number,
      status: ret.status,
      eligibility_verified: ret.eligibility_verified,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Return request failed" },
      { status: 400 }
    );
  }
}
