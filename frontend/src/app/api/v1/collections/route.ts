import { NextResponse } from "next/server";
import { getCatalogueProducts } from "@/lib/supabase/catalogue";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const products = await getCatalogueProducts();
    const collections = Array.from(new Set(products.map((product) => product.collection_name))).sort();
    const categories = Array.from(new Set(products.map((product) => product.category))).sort();
    return NextResponse.json({ collections, categories });
  } catch (error) {
    console.error("GET /api/v1/collections failed:", error);
    return NextResponse.json({ detail: "Unable to load collections" }, { status: 500 });
  }
}
