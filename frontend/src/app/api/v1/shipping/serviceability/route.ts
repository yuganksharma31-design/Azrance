import { NextRequest, NextResponse } from "next/server";
import { checkServiceability } from "@/lib/commerce/shiprocket";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const pincode = params.get("pincode") || "";
    const weightGrams = Math.max(50, Math.min(20000, Number(params.get("weight_grams") || 280)));
    const cod = params.get("cod") === "true" || params.get("cod") === "1";
    const containsAlcohol = params.get("contains_alcohol") !== "false";

    const result = await checkServiceability({
      deliveryPincode: pincode,
      weightKg: Math.max(0.25, weightGrams / 1000),
      cod,
      containsAlcohol,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Serviceability check failed" },
      { status: 400 }
    );
  }
}
