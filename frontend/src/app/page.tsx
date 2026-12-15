import React from "react";
import { HomeClient } from "@/components/home/HomeClient";
import { getCatalogueProducts, getFeaturedCatalogueReviews } from "@/lib/supabase/catalogue";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [products, reviews] = await Promise.all([
    getCatalogueProducts(),
    getFeaturedCatalogueReviews(),
  ]);
  return <HomeClient products={products} featuredReviews={reviews} />;
}
