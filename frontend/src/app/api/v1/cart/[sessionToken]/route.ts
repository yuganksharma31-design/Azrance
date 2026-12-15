import { NextRequest, NextResponse } from "next/server";
import { getOptionalCustomer } from "@/lib/auth/session";
import { serializeCart } from "@/lib/commerce/cart";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ sessionToken: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    const { sessionToken } = await params;
    const customer = await getOptionalCustomer(request);
    const cart = await serializeCart(sessionToken, customer?.customerId);
    return NextResponse.json(cart);
  } catch (err) {
    console.error("GET /api/v1/cart/[sessionToken] failed:", err);
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to load cart" },
      { status: 400 }
    );
  }
}
