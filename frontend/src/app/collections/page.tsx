import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { getCatalogueProducts } from "@/lib/supabase/catalogue";
import { ProductCard } from "@/components/product/ProductCard";
import { publicConfig } from "@/lib/public-config";

const SITE_URL = publicConfig.siteUrl;

export const metadata: Metadata = {
  title: "Perfume Collection",
  description:
    "Explore AZRANCE Eau De Parfum fragrances for Him, for Her, Unisex, and Beyond The Boundaries.",
  alternates: { canonical: `${SITE_URL}/collections` },
};

export const dynamic = "force-dynamic";

export default async function CollectionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string;
    collection?: string;
    bestseller?: string;
    search?: string;
    scent_family?: string;
    sort?: string;
  }>;
}) {
  const params = await searchParams;
  const [products, allProducts] = await Promise.all([
    getCatalogueProducts({
      category: params.category,
      collection: params.collection,
      bestseller: params.bestseller,
      search: params.search,
      scentFamily: params.scent_family,
      sort: params.sort,
    }),
    getCatalogueProducts(),
  ]);

  const scentFamilies = Array.from(new Set(allProducts.map((p) => p.scent_family))).sort();

  const activeTitle = params.search
    ? `Search: "${params.search}"`
    : params.collection ||
      (params.category === "For Him"
        ? "Men's Collection"
        : params.category === "For Her"
        ? "Women's Collection"
        : params.category === "Unisex"
        ? "Unisex Collection"
        : params.category) ||
      (params.bestseller ? "Best Sellers" : "All AZRANCE Fragrances");

  const filterLinks = [
    {
      label: "All",
      href: "/collections",
      active:
        !params.category &&
        !params.collection &&
        !params.bestseller &&
        !params.search &&
        !params.scent_family,
    },
    {
      label: "Men's (For Him)",
      href: "/collections?category=For%20Him",
      active: params.category?.toLowerCase() === "for him",
    },
    {
      label: "Women's (For Her)",
      href: "/collections?category=For%20Her",
      active: params.category?.toLowerCase() === "for her",
    },
    {
      label: "Unisex",
      href: "/collections?category=Unisex",
      active: params.category?.toLowerCase() === "unisex",
    },
    {
      label: "Beyond The Boundaries",
      href: "/collections?collection=Beyond%20The%20Boundaries",
      active: params.collection?.toLowerCase() === "beyond the boundaries",
    },
    {
      label: "Best Sellers",
      href: "/collections?bestseller=true",
      active: params.bestseller === "true",
    },
  ];

  return (
    <div className="pt-28 sm:pt-32 pb-24 bg-obsidian min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-10 sm:space-y-12">
        <div className="space-y-5 border-b border-gold/20 pb-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2">
              <p className="text-xs tracking-[0.3em] uppercase text-gold">
                AZRANCE Olfactory Archive
              </p>
              <h1 className="font-serif text-3xl sm:text-6xl text-ivory">{activeTitle}</h1>
              <p className="text-xs text-muted">
                Showing {products.length} {products.length === 1 ? "fragrance" : "fragrances"}
              </p>
            </div>

            <form action="/collections" method="GET" className="flex flex-wrap w-full lg:w-auto gap-2">
              {params.category && <input type="hidden" name="category" value={params.category} />}
              {params.collection && <input type="hidden" name="collection" value={params.collection} />}
              {params.bestseller && <input type="hidden" name="bestseller" value={params.bestseller} />}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-gold/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  name="search"
                  defaultValue={params.search || ""}
                  placeholder="Search fragrances or notes..."
                  aria-label="Search fragrances or notes"
                  className="w-full bg-charcoal border border-gold/25 pl-9 pr-3 py-2.5 text-xs text-ivory placeholder:text-muted focus:outline-none focus:border-gold"
                />
              </div>
              <select
                name="scent_family"
                defaultValue={params.scent_family || ""}
                aria-label="Filter by scent family"
                className="bg-charcoal border border-gold/25 px-3 py-2.5 text-xs text-ivory focus:outline-none focus:border-gold"
              >
                <option value="">All Scent Families</option>
                {scentFamilies.map((sf) => (
                  <option key={sf} value={sf}>
                    {sf}
                  </option>
                ))}
              </select>
              <select
                name="sort"
                defaultValue={params.sort || ""}
                aria-label="Sort fragrances"
                className="bg-charcoal border border-gold/25 px-3 py-2.5 text-xs text-ivory focus:outline-none focus:border-gold"
              >
                <option value="">Sort: Alphabetical</option>
                <option value="bestseller">Sort: Best Sellers</option>
                <option value="newest">Sort: New Arrivals</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="rating">Sort: Highest Rated</option>
              </select>
              <button
                type="submit"
                className="bg-gold text-obsidian px-4 py-2.5 text-[11px] tracking-luxury uppercase font-semibold hover:bg-gold-light transition-colors shrink-0"
              >
                Apply
              </button>
            </form>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {filterLinks.map((f) => (
              <Link
                key={f.label}
                href={f.href}
                className={`px-4 py-2 text-xs tracking-luxury uppercase border transition-colors ${
                  f.active
                    ? "bg-gold text-obsidian border-gold font-semibold"
                    : "border-gold/25 text-ivory/80 hover:border-gold hover:text-gold"
                }`}
              >
                {f.label}
              </Link>
            ))}
          </div>
        </div>

        {products.length === 0 ? (
          <div className="py-20 text-center text-muted">
            No fragrances matched this selection.{" "}
            <Link href="/collections" className="text-gold underline">
              View full collection
            </Link>
            .
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-6">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
