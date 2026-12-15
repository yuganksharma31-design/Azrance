import { NextResponse } from "next/server";
import { getCatalogueProduct, getCatalogueProducts } from "@/lib/supabase/catalogue";

type RouteContext = { params: Promise<{ slug: string }> };

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { slug } = await params;
    const product = await getCatalogueProduct(slug);
    if (!product) return NextResponse.json({ detail: "Product not found" }, { status: 404 });
    const allProducts = await getCatalogueProducts();
    const related = allProducts
      .filter((item) => item.slug !== product.slug && item.category === product.category)
      .concat(allProducts.filter((item) => item.slug !== product.slug && item.category !== product.category))
      .slice(0, 4);
    return NextResponse.json({ product, related });
  } catch (error) {
    console.error("GET /api/v1/products/[slug] failed:", error);
    return NextResponse.json({ detail: "Unable to load product" }, { status: 500 });
  }
}
