import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductDetailClient } from "@/components/product/ProductDetailClient";
import {
  getApprovedProductReviews,
  getCatalogueProduct,
  getCatalogueProducts,
} from "@/lib/supabase/catalogue";
import { publicConfig } from "@/lib/public-config";

const SITE_URL = publicConfig.siteUrl;

async function fetchProduct(slug: string) {
  const product = await getCatalogueProduct(slug);
  if (!product) return null;
  const [allProducts, reviews] = await Promise.all([
    getCatalogueProducts(),
    getApprovedProductReviews(slug),
  ]);
  const related = allProducts
    .filter((item) => item.slug !== product.slug && item.category === product.category)
    .concat(allProducts.filter((item) => item.slug !== product.slug && item.category !== product.category))
    .slice(0, 4);
  return { product, related, reviews };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await fetchProduct(slug);
  if (!data) return { title: "Fragrance Not Found" };
  const p = data.product as typeof data.product & { meta_title?: string | null; meta_description?: string | null };
  return {
    title: p.meta_title || p.name,
    description: p.meta_description || p.short_description,
    alternates: { canonical: `${SITE_URL}/products/${p.slug}` },
    openGraph: {
      title: p.meta_title || `${p.name} — AZRANCE Eau De Parfum`,
      description: p.meta_description || p.short_description,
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
    ...(p.review_count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: p.average_rating,
            reviewCount: p.review_count,
          },
        }
      : {}),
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
