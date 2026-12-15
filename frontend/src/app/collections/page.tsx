import React from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Product } from "@/lib/types";
import { ProductCard } from "@/components/product/ProductCard";
import { FALLBACK_PRODUCTS } from "@/lib/fallback-catalog";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export const metadata = {
  title: "Perfume Collection",
  description:
    "Explore AZRANCE Eau De Parfum fragrances for Him, for Her, Unisex, and Beyond The Boundaries.",
};

function matchesFallback(
  p: Product,
  params: { category?: string; collection?: string; bestseller?: string; search?: string }
): boolean {
  if (params.category && p.category.toLowerCase() !== params.category.toLowerCase()) {
    return false;
  }
  if (params.collection && p.collection_name.toLowerCase() !== params.collection.toLowerCase()) {
    return false;
  }
  if (params.bestseller === "true" && !p.is_bestseller) {
    return false;
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    const slugQ = q.replace(/\s+/g, "-");
    const noteNames = [...p.top_notes, ...p.heart_notes, ...p.base_notes]
      .map((n) => n.name.toLowerCase())
      .join(" ");
    const haystack = [
      p.name,
      p.slug,
      p.subtitle || "",
      p.inspired_by || "",
      p.category,
      p.collection_name,
      p.scent_family,
      p.short_description,
      noteNames,
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(q) && !p.slug.toLowerCase().includes(slugQ)) {
      return false;
    }
  }
  return true;
}

export default async function CollectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; collection?: string; bestseller?: string; search?: string }>;
}) {
  const params = await searchParams;
  const qs = new URLSearchParams();
  if (params.category) qs.set("category", params.category);
  if (params.collection) qs.set("collection", params.collection);
  if (params.bestseller) qs.set("bestseller", params.bestseller);
  if (params.search) qs.set("search", params.search);

  let products: Product[] = [];
  try {
    const res = await fetch(`${API_BASE}/products?${qs.toString()}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const json = await res.json();
      products = json.products || [];
    } else {
      products = FALLBACK_PRODUCTS.filter((p) => matchesFallback(p, params));
    }
  } catch {
    products = FALLBACK_PRODUCTS.filter((p) => matchesFallback(p, params));
  }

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
      active: !params.category && !params.collection && !params.bestseller && !params.search,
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

            <form action="/collections" method="GET" className="flex w-full lg:w-80 gap-2">
              <div className="relative flex-1">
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
              <button
                type="submit"
                className="bg-gold text-obsidian px-4 py-2.5 text-[11px] tracking-luxury uppercase font-semibold hover:bg-gold-light transition-colors shrink-0"
              >
                Search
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
