import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductDetailClient } from "@/components/product/ProductDetailClient";
import { Product } from "@/lib/types";
import { FALLBACK_PRODUCTS } from "@/lib/fallback-catalog";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://azrance.netlify.app";

async function fetchProduct(slug: string): Promise<{ product: Product; related: Product[]; reviews: any[] } | null> {
  try {
    const res = await fetch(`${API_BASE}/products/${slug}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const revRes = await fetch(`${API_BASE}/products/${slug}/reviews`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    const revData = revRes.ok ? await revRes.json() : { reviews: [] };
    return { product: data.product, related: data.related || [], reviews: revData.reviews || [] };
  } catch {
    const found = FALLBACK_PRODUCTS.find((p) => p.slug === slug);
    if (!found) return null;
    const sameCategory = FALLBACK_PRODUCTS.filter(
      (p) => p.slug !== slug && p.category === found.category
    );
    const others = FALLBACK_PRODUCTS.filter(
      (p) => p.slug !== slug && p.category !== found.category
    );
    const related = [...sameCategory, ...others].slice(0, 4);
    return { product: found, related, reviews: [] };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await fetchProduct(slug);
  if (!data) return { title: "Fragrance Not Found" };
  const p = data.product;
  return {
    title: p.name,
    description: p.short_description,
    alternates: { canonical: `${SITE_URL}/products/${p.slug}` },
    openGraph: {
      title: `${p.name} — AZRANCE Eau De Parfum`,
      description: p.short_description,
      images: p.images[0]?.image_url ? [p.images[0].image_url] : [],
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await fetchProduct(slug);
  if (!data) notFound();

  const p = data.product;
  const variant = p.variants[0];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `AZRANCE ${p.name}`,
    image: p.images.map((im) => im.image_url),
    description: p.short_description,
    sku: variant?.sku,
    brand: { "@type": "Brand", name: "AZRANCE" },
    offers: {
      "@type": "Offer",
      priceCurrency: "INR",
      price: variant?.price ?? 799,
      availability:
        (variant?.available_stock ?? 0) > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      url: `${SITE_URL}/products/${p.slug}`,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <ProductDetailClient
        product={p}
        related={data.related}
        initialReviews={data.reviews}
      />
    </>
  );
}
