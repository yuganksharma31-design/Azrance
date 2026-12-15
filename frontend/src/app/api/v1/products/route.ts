import { NextRequest, NextResponse } from "next/server";
import { getCatalogueProducts } from "@/lib/supabase/catalogue";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const products = await getCatalogueProducts({
      category: params.get("category") ?? undefined,
      collection: params.get("collection") ?? undefined,
      bestseller: params.get("bestseller") ?? undefined,
      search: params.get("search") ?? undefined,
    });
    return NextResponse.json({ products });
  } catch (error) {
    console.error("GET /api/v1/products failed:", error);
    return NextResponse.json({ detail: "Unable to load products" }, { status: 500 });
  }
}
