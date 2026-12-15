"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import { Eye, ShoppingBag, X } from "lucide-react";
import { Product } from "@/lib/types";
import { useCartStore } from "@/lib/cart-store";

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { addItem } = useCartStore();
  const [quickView, setQuickView] = useState(false);
  const [adding, setAdding] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const primaryVariant = product.variants[0];
  const primaryImage = product.images[0]?.image_url || "/images/azrance/products/blue-intense-1.jpg";
  const price = primaryVariant?.price ?? 799;
  const compare = primaryVariant?.compare_at_price;
  const inStock = (primaryVariant?.available_stock ?? 0) > 0;
  const discountPct =
    compare && compare > price ? Math.round(((compare - price) / compare) * 100) : 0;

  async function handleAdd(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!primaryVariant) return;
    setAdding(true);
    try {
      await addItem(primaryVariant.id, 1);
    } finally {
      setAdding(false);
    }
  }

  return (
    <>
      <motion.article
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = (e.clientX - rect.left) / rect.width - 0.5;
          const py = (e.clientY - rect.top) / rect.height - 0.5;
          setTilt({ rx: -py * 6, ry: px * 6 });
        }}
        onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
        animate={{ rotateX: tilt.rx, rotateY: tilt.ry }}
        transition={{ type: "spring", stiffness: 220, damping: 24 }}
        style={{ transformPerspective: 900 }}
        className="group relative bg-onyx border border-white/10 hover:border-gold/45 transition-colors duration-500 flex flex-col"
      >
        <Link href={`/products/${product.slug}`} className="block relative aspect-[4/5] overflow-hidden bg-charcoal">
          <Image
            src={primaryImage}
            alt={product.name}
            fill
            className="object-cover transition-transform duration-700 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-obsidian/80 via-transparent to-transparent opacity-70" />

          {/* Badges */}
          <div className="absolute top-3 left-3 flex flex-col gap-1.5">
            {discountPct > 0 && (
              <span className="bg-gold text-obsidian text-[10px] tracking-luxury uppercase font-semibold px-2.5 py-1">
                -{discountPct}%
              </span>
            )}
            {product.is_bestseller && (
              <span className="bg-obsidian/85 border border-gold/40 text-gold text-[10px] tracking-luxury uppercase px-2.5 py-1">
                Best Seller
              </span>
            )}
          </div>

          {/* Hover quick actions */}
          <div className="absolute bottom-2 left-2 right-2 flex gap-1.5 opacity-100 translate-y-0 sm:bottom-3 sm:left-3 sm:right-3 sm:gap-2 sm:opacity-0 sm:translate-y-2 sm:group-hover:opacity-100 sm:group-hover:translate-y-0 transition-all duration-300">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setQuickView(true);
              }}
              className="flex-1 bg-obsidian/95 backdrop-blur-md border border-gold/30 text-ivory py-2 sm:py-2.5 text-[9px] sm:text-[10px] tracking-wider uppercase hover:border-gold flex items-center justify-center gap-1"
            >
              <Eye className="w-3.5 h-3.5" />
              Quick View
            </button>
            <button
              type="button"
              disabled={adding || !inStock}
              onClick={handleAdd}
              className="flex-1 bg-gold text-obsidian py-2 sm:py-2.5 text-[9px] sm:text-[10px] tracking-wider uppercase font-semibold hover:bg-gold-light flex items-center justify-center gap-1 disabled:opacity-50"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              {adding ? "Adding..." : inStock ? "Add to Bag" : "Out of Stock"}
            </button>
          </div>
        </Link>

        <div className="p-3 sm:p-5 flex-1 flex flex-col justify-between space-y-2 sm:space-y-3">
          <div>
            <p className="text-[9px] sm:text-[10px] tracking-wider sm:tracking-luxury uppercase text-gold/80">
              {product.category} · {product.scent_family}
            </p>
            <Link href={`/products/${product.slug}`}>
              <h3 className="font-serif text-base sm:text-2xl leading-tight text-ivory group-hover:text-gold transition-colors mt-1">
                {product.name}
              </h3>
            </Link>
            {product.inspired_by && (
              <p className="text-xs text-muted mt-1 line-clamp-1">{product.inspired_by}</p>
            )}
          </div>

          <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-baseline gap-2.5">
              <span className="text-base font-medium text-ivory">₹{price.toFixed(0)}</span>
              {compare && (
                <span className="text-xs text-muted line-through">₹{compare.toFixed(0)}</span>
              )}
            </div>
            <span className="text-[11px] tracking-wider uppercase text-muted">
              {product.variants.map((v) => v.size_label).join(" / ")}
            </span>
          </div>
        </div>
      </motion.article>

      {/* Quick View Modal */}
      {quickView && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4 bg-black/80 backdrop-blur-md">
          <div className="relative my-auto w-full max-w-2xl max-h-[92dvh] overflow-y-auto bg-onyx border border-gold/30 grid grid-cols-1 md:grid-cols-2">
            <button
              type="button"
              aria-label="Close quick view"
              onClick={() => setQuickView(false)}
              className="absolute top-3 right-3 z-10 p-2 bg-obsidian/80 text-ivory hover:text-gold"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="relative aspect-[4/3] sm:aspect-[4/5] bg-charcoal">
              <Image src={primaryImage} alt={product.name} fill className="object-cover" />
            </div>
            <div className="p-4 sm:p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <p className="text-[10px] tracking-luxury uppercase text-gold">
                  {product.collection_name} · {product.category}
                </p>
                <h3 className="font-serif text-3xl text-ivory">{product.name}</h3>
                {product.inspired_by && (
                  <p className="text-xs text-gold/80">{product.inspired_by}</p>
                )}
                <div className="flex items-baseline gap-3 pt-1">
                  <span className="text-xl text-ivory font-medium">₹{price.toFixed(0)}</span>
                  {compare && (
                    <span className="text-sm text-muted line-through">₹{compare.toFixed(0)}</span>
                  )}
                </div>
                <p className="text-xs text-ivory/75 leading-relaxed pt-2">
                  {product.short_description}
                </p>
                <div className="pt-3 space-y-1.5 text-xs">
                  <p>
                    <span className="text-gold uppercase tracking-wider">Top:</span>{" "}
                    <span className="text-ivory/80">
                      {product.top_notes.map((n) => n.name).join(", ")}
                    </span>
                  </p>
                  <p>
                    <span className="text-gold uppercase tracking-wider">Heart:</span>{" "}
                    <span className="text-ivory/80">
                      {product.heart_notes.map((n) => n.name).join(", ")}
                    </span>
                  </p>
                  <p>
                    <span className="text-gold uppercase tracking-wider">Base:</span>{" "}
                    <span className="text-ivory/80">
                      {product.base_notes.map((n) => n.name).join(", ")}
                    </span>
                  </p>
                </div>
              </div>
              <div className="space-y-2 pt-4">
                <button
                  type="button"
                  disabled={adding || !inStock}
                  onClick={async (e) => {
                    await handleAdd(e);
                    setQuickView(false);
                  }}
                  className="w-full bg-gold text-obsidian py-3 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light transition-colors disabled:opacity-50"
                >
                  {adding
                    ? "Adding..."
                    : inStock
                    ? `Add ${primaryVariant?.size_label || "50 ml"} to Bag`
                    : "Currently Out of Stock"}
                </button>
                <Link
                  href={`/products/${product.slug}`}
                  onClick={() => setQuickView(false)}
                  className="block w-full text-center border border-gold/30 py-2.5 text-xs tracking-luxury uppercase text-ivory hover:border-gold"
                >
                  View Full Fragrance Story
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
