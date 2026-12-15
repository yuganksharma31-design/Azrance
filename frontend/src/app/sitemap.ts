import type { MetadataRoute } from "next";
import { getCatalogueProducts } from "@/lib/supabase/catalogue";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://azrance.netlify.app";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = [
    "",
    "/collections",
    "/about",
    "/contact",
    "/policies/shipping",
    "/policies/refund",
    "/policies/privacy",
    "/policies/terms",
  ].map((route) => ({
    url: `${SITE_URL}${route}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: route === "" ? 1.0 : 0.7,
  }));

  try {
    const products = await getCatalogueProducts();
    const prodRoutes = products.map((p) => ({
      url: `${SITE_URL}/products/${p.slug}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.9,
    }));
    return [...staticRoutes, ...prodRoutes];
  } catch {
    return staticRoutes;
  }
}
