import type { MetadataRoute } from "next";
import { createClient } from "@/lib/supabase/server";
import { publicConfig } from "@/lib/public-config";

const SITE_URL = publicConfig.siteUrl;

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
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("products")
      .select("slug")
      .eq("is_active", true)
      .order("name", { ascending: true });

    if (error || !data) return staticRoutes;

    const prodRoutes = data.map((p) => ({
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
