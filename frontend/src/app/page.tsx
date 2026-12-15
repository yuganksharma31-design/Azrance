import React from "react";
import { HomeClient } from "@/components/home/HomeClient";
import { Product } from "@/lib/types";
import { FALLBACK_PRODUCTS } from "@/lib/fallback-catalog";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

async function getHomeData(): Promise<{ products: Product[]; reviews: any[] }> {
  try {
    const [pRes, rRes] = await Promise.all([
      fetch(`${API_BASE}/products`, { cache: "no-store", signal: AbortSignal.timeout(4000) }),
      fetch(`${API_BASE}/reviews/featured`, { cache: "no-store", signal: AbortSignal.timeout(4000) }),
    ]);
    const pJson = pRes.ok ? await pRes.json() : { products: FALLBACK_PRODUCTS };
    const rJson = rRes.ok ? await rRes.json() : { reviews: [] };
    return {
      products: pJson.products?.length ? pJson.products : FALLBACK_PRODUCTS,
      reviews: rJson.reviews || [],
    };
  } catch {
    return { products: FALLBACK_PRODUCTS, reviews: [] };
  }
}

export default async function HomePage() {
  const { products, reviews } = await getHomeData();
  return <HomeClient products={products} featuredReviews={reviews} />;
}
