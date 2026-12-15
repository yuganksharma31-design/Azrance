"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Heart, Maximize2, ShieldCheck, ShoppingBag, Star, Truck, X } from "lucide-react";
import { Product } from "@/lib/types";
import { apiFetch } from "@/lib/api";
import { useCartStore } from "@/lib/cart-store";
import { InteractivePyramid } from "./InteractivePyramid";
import { ProductCard } from "./ProductCard";

interface ReviewItem {
  id: number;
  author_name: string;
  rating: number;
  title: string;
  body: string;
  is_verified_purchase: boolean;
  created_at: string;
}

const FAQS = [
  {
    q: "What is the concentration and volume of AZRANCE bottles?",
    a: "All standard AZRANCE full-size bottles are Eau De Parfum in a 50 ml crystal glass flacon.",
  },
  {
    q: "How are perfumes shipped across India?",
    a: "Because fine fragrances contain perfumery alcohol, AZRANCE dispatches orders strictly through Shiprocket-approved surface/DG-eligible courier partners for safe delivery.",
  },
  {
    q: "What is the AZRANCE return policy?",
    a: "Unopened and unused 50 ml fragrances in original sealed packaging may be requested for return within 5 days of delivery. 8 ml paid testers and opened bottles are non-returnable.",
  },
];

export function ProductDetailClient({
  product,
  related,
  initialReviews,
}: {
  product: Product;
  related: Product[];
  initialReviews: ReviewItem[];
}) {
  const router = useRouter();
  const { addItem } = useCartStore();
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [selectedImgIdx, setSelectedImgIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [wishlistMsg, setWishlistMsg] = useState<string | null>(null);
  const [wishlisted, setWishlisted] = useState(false);

  // Review form
  const [reviews] = useState<ReviewItem[]>(initialReviews);
  const [revName, setRevName] = useState("");
  const [revEmail, setRevEmail] = useState("");
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState("");
  const [revBody, setRevBody] = useState("");
  const [revMsg, setRevMsg] = useState<string | null>(null);

  const variant = product.variants[selectedVariantIdx] || product.variants[0];
  const activeImage =
    product.images[selectedImgIdx]?.image_url ||
    product.images[0]?.image_url ||
    "/images/azrance/products/blue-intense-1.jpg";
  const discountPct =
    variant?.compare_at_price && variant.compare_at_price > variant.price
      ? Math.round(((variant.compare_at_price - variant.price) / variant.compare_at_price) * 100)
      : 0;

  async function handleAddToBag(goToCheckout = false) {
    if (!variant) return;
    setBusy(true);
    try {
      await addItem(variant.id, quantity);
      if (goToCheckout) {
        router.push("/checkout");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleWishlist() {
    setWishlistMsg(null);
    const tok = typeof window !== "undefined" ? window.localStorage.getItem("azrance_customer_token") : null;
    try {
      if (wishlisted) {
        await apiFetch(`/auth/wishlist?product_id=${product.id}`, { method: "DELETE" }, tok);
        setWishlisted(false);
        setWishlistMsg("Removed from your wishlist.");
      } else {
        await apiFetch(
          "/auth/wishlist",
          { method: "POST", body: JSON.stringify({ product_id: product.id }) },
          tok
        );
        setWishlisted(true);
        setWishlistMsg("Saved to your wishlist.");
      }
    } catch {
      setWishlistMsg("Sign in on My Account to save fragrances to your wishlist.");
    }
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    setRevMsg(null);
    try {
      const res = await apiFetch<{ message: string }>(`/products/${product.slug}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          author_name: revName,
          author_email: revEmail,
          rating: revRating,
          title: revTitle,
          body: revBody,
        }),
      });
      setRevMsg(res.message);
      setRevName("");
      setRevEmail("");
      setRevTitle("");
      setRevBody("");
    } catch (err) {
      setRevMsg(err instanceof Error ? err.message : "Could not submit review");
    }
  }

  return (
    <div className="pt-24 sm:pt-28 pb-16 sm:pb-24 bg-obsidian text-ivory min-h-screen overflow-x-clip">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-14 sm:space-y-20">
        {/* Breadcrumb */}
        <nav className="text-[11px] sm:text-xs tracking-luxury uppercase text-muted flex flex-wrap items-center gap-2">
          <Link href="/" className="hover:text-gold">
            Home
          </Link>
          <span>/</span>
          <Link href="/collections" className="hover:text-gold">
            Collection
          </Link>
          <span>/</span>
          <span className="text-gold">{product.name}</span>
        </nav>

        {/* Top Split: Gallery + Purchase Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* LEFT: Gallery + Zoom + Fullscreen */}
          <div className="lg:col-span-6 space-y-4">
            <div className="relative aspect-[4/5] bg-charcoal border border-gold/25 overflow-hidden group">
              <Image
                src={activeImage}
                alt={product.name}
                fill
                className="object-cover transition-transform duration-700 group-hover:scale-110 cursor-zoom-in"
                onClick={() => setLightboxOpen(true)}
              />
              <button
                type="button"
                aria-label="Open fullscreen image viewer"
                onClick={() => setLightboxOpen(true)}
                className="absolute bottom-4 right-4 bg-obsidian/85 border border-gold/30 p-2.5 text-ivory hover:text-gold"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
            {product.images.length > 1 && (
              <div className="flex gap-3">
                {product.images.map((im, idx) => (
                  <button
                    key={im.id}
                    type="button"
                    onClick={() => setSelectedImgIdx(idx)}
                    className={`relative w-20 h-24 border overflow-hidden ${
                      idx === selectedImgIdx ? "border-gold" : "border-white/15 opacity-70"
                    }`}
                  >
                    <Image src={im.image_url} alt={im.alt_text} fill className="object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* RIGHT: Details & Purchase */}
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-2">
              <p className="text-xs tracking-[0.28em] uppercase text-gold">
                {product.collection_name} · {product.category}
              </p>
              <h1 className="font-serif text-4xl sm:text-5xl text-ivory">{product.name}</h1>
              {product.inspired_by && (
                <p className="text-sm text-gold/85">{product.inspired_by}</p>
              )}
            </div>

            {product.review_count > 0 && (
              <div className="flex items-center gap-2 text-xs text-ivory/80">
                <div className="flex text-gold">
                  {Array.from({ length: Math.round(product.average_rating) }).map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-gold" />
                  ))}
                </div>
                <span>
                  {product.average_rating.toFixed(1)} ({product.review_count} verified reviews)
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-baseline gap-3 sm:gap-4 border-y border-white/10 py-4">
              <span className="font-serif text-3xl sm:text-4xl text-gold">
                ₹{variant?.price.toFixed(0)}
              </span>
              {variant?.compare_at_price && (
                <span className="text-base sm:text-lg text-muted line-through">
                  ₹{variant.compare_at_price.toFixed(0)}
                </span>
              )}
              {discountPct > 0 && (
                <span className="bg-gold/15 border border-gold/40 text-gold text-xs px-2.5 py-0.5 uppercase tracking-wider">
                  Save {discountPct}%
                </span>
              )}
              <span className="text-xs text-muted sm:ml-auto">Incl. of all taxes</span>
            </div>

            <p className="text-sm sm:text-base text-ivory/80 leading-relaxed">
              {product.short_description}
            </p>

            {/* Size Selection */}
            <div className="space-y-2">
              <span className="block text-xs tracking-luxury uppercase text-gold">
                Select Size
              </span>
              <div className="flex flex-wrap gap-3">
                {product.variants.map((v, idx) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVariantIdx(idx)}
                    className={`px-5 py-3 text-xs tracking-luxury uppercase border transition-colors ${
                      idx === selectedVariantIdx
                        ? "border-gold bg-gold/15 text-gold font-semibold"
                        : "border-white/20 text-ivory/80 hover:border-gold/50"
                    }`}
                  >
                    {v.size_label} — ₹{v.price.toFixed(0)}
                  </button>
                ))}
              </div>
              {variant && (
                <p className="text-xs text-muted">
                  {variant.available_stock > 0
                    ? variant.low_stock
                      ? `Only ${variant.available_stock} flacons remaining in atelier stock`
                      : "In stock & ready to dispatch from Mumbai"
                    : "Currently out of stock"}
                </p>
              )}
            </div>

            {/* Quantity & Action Buttons */}
            <div className="space-y-3 pt-2">
              <div className="flex items-stretch gap-3">
                <div className="inline-flex items-center border border-gold/30 bg-charcoal shrink-0">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="px-3.5 sm:px-4 py-3 min-h-[48px] text-sm hover:text-gold"
                  >
                    −
                  </button>
                  <span className="px-3 sm:px-4 text-sm">{quantity}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                    className="px-3.5 sm:px-4 py-3 min-h-[48px] text-sm hover:text-gold"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busy || (variant?.available_stock ?? 0) <= 0}
                  onClick={() => handleAddToBag(false)}
                  className="flex-1 min-w-0 min-h-[48px] bg-gold text-obsidian px-4 py-3.5 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  {busy ? "Adding..." : "Add to Bag"}
                </button>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={busy || (variant?.available_stock ?? 0) <= 0}
                  onClick={() => handleAddToBag(true)}
                  className="flex-1 min-h-[48px] border border-gold text-gold py-3.5 text-xs tracking-luxury uppercase hover:bg-gold hover:text-obsidian transition-colors disabled:opacity-50"
                >
                  Buy Now — Express Checkout
                </button>
                <button
                  type="button"
                  aria-label="Save to wishlist"
                  onClick={handleToggleWishlist}
                  className={`min-h-[48px] px-4 border transition-colors flex items-center justify-center ${
                    wishlisted
                      ? "border-gold bg-gold/15 text-gold"
                      : "border-white/20 text-ivory/80 hover:border-gold hover:text-gold"
                  }`}
                >
                  <Heart className={`w-4 h-4 ${wishlisted ? "fill-gold" : ""}`} />
                </button>
              </div>
              {wishlistMsg && <p className="text-xs text-gold">{wishlistMsg}</p>}
            </div>

            {/* Specifications Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 sm:p-5 bg-onyx border border-white/10 text-xs">
              <div>
                <span className="text-muted block">Concentration</span>
                <span className="text-ivory font-medium">{product.concentration}</span>
              </div>
              <div>
                <span className="text-muted block">Scent Family</span>
                <span className="text-ivory font-medium">{product.scent_family}</span>
              </div>
              <div>
                <span className="text-muted block">Occasions</span>
                <span className="text-ivory font-medium">{product.occasions || "Versatile"}</span>
              </div>
              <div>
                <span className="text-muted block">HSN / SKU</span>
                <span className="text-ivory font-medium">
                  {product.hsn_code} · {variant?.sku}
                </span>
              </div>
            </div>

            <div className="space-y-2 text-xs text-muted">
              <p className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-gold" />
                Shipped via Shiprocket DG-verified surface couriers across India.
              </p>
              <p className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-gold" />
                Razorpay 256-bit secured payments (UPI, Cards, Net Banking, Wallets) &amp; COD.
              </p>
              <p className="flex items-center gap-2">
                <Check className="w-4 h-4 text-gold" />
                5-day unopened/unused return policy (8 ml testers non-returnable).
              </p>
            </div>
          </div>
        </div>

        {/* 1. Fragrance Story */}
        <section className="p-8 sm:p-12 bg-onyx border border-gold/20 space-y-4">
          <p className="text-xs tracking-[0.3em] uppercase text-gold">The Olfactory Story</p>
          <h2 className="font-serif text-3xl sm:text-4xl text-ivory">Fragrance Story</h2>
          <p className="text-base text-ivory/80 leading-relaxed max-w-4xl">
            {product.fragrance_story}
          </p>
        </section>

        {/* 2. Interactive 3D Fragrance Pyramid */}
        <section className="space-y-6">
          <div className="space-y-2">
            <p className="text-xs tracking-[0.3em] uppercase text-gold">
              Three-Tier Scent Architecture
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-ivory">
              Interactive Fragrance Pyramid
            </h2>
          </div>
          <InteractivePyramid product={product} show3D />
        </section>

        {/* 3. Customer Reviews + Submission */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 border-t border-white/10 pt-14">
          <div className="lg:col-span-7 space-y-6">
            <h2 className="font-serif text-3xl text-ivory">Client Reviews</h2>
            {reviews.length === 0 ? (
              <p className="text-sm text-muted">
                No published reviews for {product.name} yet. Submit your experience using the form.
              </p>
            ) : (
              <div className="space-y-4">
                {reviews.map((r) => (
                  <div key={r.id} className="p-5 bg-onyx border border-white/10 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex text-gold">
                        {Array.from({ length: r.rating }).map((_, i) => (
                          <Star key={i} className="w-3.5 h-3.5 fill-gold" />
                        ))}
                      </div>
                      {r.is_verified_purchase && (
                        <span className="text-[10px] tracking-wider uppercase text-gold border border-gold/30 px-2 py-0.5">
                          Verified Purchase
                        </span>
                      )}
                    </div>
                    <h4 className="font-serif text-xl text-ivory">{r.title}</h4>
                    <p className="text-sm text-ivory/75">{r.body}</p>
                    <p className="text-xs text-muted">— {r.author_name}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 p-6 bg-onyx border border-gold/20 space-y-4">
            <h3 className="font-serif text-2xl text-ivory">Write a Review</h3>
            <form onSubmit={submitReview} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Your Name"
                value={revName}
                onChange={(e) => setRevName(e.target.value)}
                className="w-full bg-charcoal border border-white/15 px-3 py-2.5 text-sm text-ivory"
              />
              <input
                type="email"
                required
                placeholder="Order Email (verifies purchase status)"
                value={revEmail}
                onChange={(e) => setRevEmail(e.target.value)}
                className="w-full bg-charcoal border border-white/15 px-3 py-2.5 text-sm text-ivory"
              />
              <select
                value={revRating}
                onChange={(e) => setRevRating(Number(e.target.value))}
                className="w-full bg-charcoal border border-white/15 px-3 py-2.5 text-sm text-ivory"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} Stars
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Review Headline"
                value={revTitle}
                onChange={(e) => setRevTitle(e.target.value)}
                className="w-full bg-charcoal border border-white/15 px-3 py-2.5 text-sm text-ivory"
              />
              <textarea
                required
                minLength={10}
                rows={4}
                placeholder="Share how this fragrance wears for you..."
                value={revBody}
                onChange={(e) => setRevBody(e.target.value)}
                className="w-full bg-charcoal border border-white/15 px-3 py-2.5 text-sm text-ivory"
              />
              <button
                type="submit"
                className="w-full bg-gold text-obsidian py-3 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light"
              >
                Submit for Moderation
              </button>
              {revMsg && <p className="text-xs text-gold">{revMsg}</p>}
            </form>
          </div>
        </section>

        {/* 4. FAQs */}
        <section className="space-y-4 border-t border-white/10 pt-14">
          <h2 className="font-serif text-3xl text-ivory">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {FAQS.map((f, idx) => (
              <div key={idx} className="border border-white/10 bg-onyx">
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="w-full flex items-center justify-between p-5 text-left text-sm font-medium text-ivory"
                >
                  <span>{f.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-gold transition-transform ${
                      openFaq === idx ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {openFaq === idx && (
                  <div className="px-5 pb-5 text-sm text-muted leading-relaxed">{f.a}</div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* 5. Related Fragrances */}
        {related.length > 0 && (
          <section className="space-y-8 border-t border-white/10 pt-14">
            <h2 className="font-serif text-3xl text-ivory">Related Fragrances</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {related.map((r) => (
                <ProductCard key={r.id} product={r} />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Fullscreen Image Lightbox */}
      {lightboxOpen && (
        <div
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-6"
        >
          <button
            type="button"
            aria-label="Close fullscreen image"
            onClick={() => setLightboxOpen(false)}
            className="absolute top-6 right-6 text-ivory hover:text-gold"
          >
            <X className="w-7 h-7" />
          </button>
          <img
            src={activeImage}
            alt={product.name}
            className="max-h-[90vh] max-w-[90vw] object-contain"
          />
        </div>
      )}
    </div>
  );
}
