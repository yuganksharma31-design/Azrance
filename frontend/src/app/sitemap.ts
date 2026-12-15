import type { MetadataRoute } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://azrance.netlify.app";
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = ["", "/collections", "/about", "/contact", "/policies/shipping", "/policies/refund", "/policies/privacy", "/policies/terms"].map(
    (route) => ({
      url: `${SITE_URL}${route}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: route === "" ? 1.0 : 0.7,
    })
  );

  try {
    const res = await fetch(`${API_BASE}/products`, { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      const prodRoutes = (json.products || []).map((p: { slug: string }) => ({
        url: `${SITE_URL}/products/${p.slug}`,
        lastModified: new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.9,
      }));
      return [...staticRoutes, ...prodRoutes];
    }
  } catch {
    // fallback to static routes
  }
  return staticRoutes;
}
