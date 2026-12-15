"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, Sparkles, Star } from "lucide-react";
import { Product } from "@/lib/types";
import { apiFetch } from "@/lib/api";
import { ProductCard } from "@/components/product/ProductCard";
import { InteractivePyramid } from "@/components/product/InteractivePyramid";

gsap.registerPlugin(ScrollTrigger);

const HeroScene3D = dynamic(
  () => import("@/components/three/HeroScene3D").then((m) => m.HeroScene3D),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full bg-obsidian flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border border-gold/40 border-t-gold rounded-full animate-spin mx-auto" />
          <p className="text-[10px] tracking-luxury uppercase text-gold/70">
            Entering AZRANCE Atelier
          </p>
        </div>
      </div>
    ),
  }
);

interface FeaturedReview {
  id: number;
  product_name: string;
  product_slug: string;
  author_name: string;
  rating: number;
  title: string;
  body: string;
  is_verified_purchase: boolean;
}

const ATMOSPHERE_STYLES: Record<string, string> = {
  oud: "from-[#1e120a] via-[#0d0907] to-[#080808] border-amber-800/30",
  aquatic: "from-[#091b26] via-[#081016] to-[#080808] border-sky-800/30",
  floral: "from-[#211018] via-[#120b0f] to-[#080808] border-rose-800/30",
  amber: "from-[#241809] via-[#120d07] to-[#080808] border-gold/30",
  woody: "from-[#1c130d] via-[#0f0b08] to-[#080808] border-stone-700/40",
};

export function HomeClient({
  products,
  featuredReviews,
}: {
  products: Product[];
  featuredReviews: FeaturedReview[];
}) {
  const heroRef = useRef<HTMLDivElement>(null);
  const heroTextRef = useRef<HTMLDivElement>(null);
  const [scrollProgress, setScrollProgress] = useState(0);

  // Category filter state
  const [activeFilter, setActiveFilter] = useState<string>("All");
  // Interactive 3D notes selector
  const [notesProductSlug, setNotesProductSlug] = useState<string>(
    products[0]?.slug || "blue-intense"
  );
  // Newsletter state
  const [newsletterEmail, setNewsletterEmail] = useState("");
  const [newsletterMsg, setNewsletterMsg] = useState<string | null>(null);
  const [newsletterBusy, setNewsletterBusy] = useState(false);

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    if (heroTextRef.current) {
      gsap.fromTo(
        heroTextRef.current.children,
        { y: 28, opacity: 0 },
        { y: 0, opacity: 1, duration: 1.0, stagger: 0.14, ease: "power3.out" }
      );
    }

    const onScroll = () => {
      if (!heroRef.current) return;
      const rect = heroRef.current.getBoundingClientRect();
      const prog = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height)));
      setScrollProgress(prog);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const filteredProducts = useMemo(() => {
    switch (activeFilter) {
      case "For Him":
        return products.filter((p) => p.category === "For Him");
      case "For Her":
        return products.filter((p) => p.category === "For Her");
      case "Unisex":
        return products.filter((p) => p.category === "Unisex");
      case "Best Sellers":
        return products.filter((p) => p.is_bestseller);
      case "New Arrivals":
        return products.filter((p) => p.is_new_arrival);
      default:
        return products;
    }
  }, [products, activeFilter]);

  const selectedNotesProduct = useMemo(
    () => products.find((p) => p.slug === notesProductSlug) || products[0],
    [products, notesProductSlug]
  );

  const signatureProducts = useMemo(
    () => products.filter((p) => p.is_signature).slice(0, 4),
    [products]
  );

  async function handleNewsletter(e: React.FormEvent) {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setNewsletterBusy(true);
    setNewsletterMsg(null);
    try {
      const res = await apiFetch<{ message: string }>("/newsletter/subscribe", {
        method: "POST",
        body: JSON.stringify({ email: newsletterEmail, source: "homepage_section" }),
      });
      setNewsletterMsg(res.message);
      setNewsletterEmail("");
    } catch (err) {
      setNewsletterMsg(err instanceof Error ? err.message : "Could not subscribe");
    } finally {
      setNewsletterBusy(false);
    }
  }

  return (
    <div className="bg-obsidian text-ivory overflow-x-clip">
      {/* ==================== SECTION 1: TWO-ZONE 3D STUDIO HERO ==================== */}
      <section
        ref={heroRef}
        className="relative w-full bg-obsidian pt-24 pb-10 sm:pt-28 sm:pb-14 lg:min-h-[82vh] lg:flex lg:items-center overflow-hidden"
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 w-full grid grid-cols-1 lg:grid-cols-12 items-center gap-6 lg:gap-10">
          {/* Dedicated Editorial Copy Zone */}
          <div
            ref={heroTextRef}
            className="lg:col-span-6 space-y-4 sm:space-y-6 text-left z-10"
          >
            <p className="text-[10px] sm:text-xs tracking-[0.26em] sm:tracking-[0.35em] uppercase text-gold">
              AZRANCE · Taha&apos;if of Love
            </p>
            <h1 className="font-serif text-[2.5rem] sm:text-6xl lg:text-[5rem] leading-[0.98] tracking-tight text-ivory">
              SCENTS THAT
              <br />
              <span className="gold-shimmer-text">TELL YOUR STORY.</span>
            </h1>
            <p className="text-sm sm:text-lg text-ivory/80 font-light leading-relaxed max-w-md">
              A refined collection of luxury perfumes, crafted for moments that matter.
            </p>
            <div className="flex flex-wrap gap-3 sm:gap-4 pt-2">
              <Link
                href="/collections"
                className="bg-gold text-obsidian px-6 sm:px-8 py-3.5 sm:py-4 min-h-[48px] text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light transition-colors inline-flex items-center gap-2"
              >
                Explore Collection
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="#olfactory-architecture"
                className="border border-gold/40 text-gold px-5 sm:px-7 py-3.5 sm:py-4 min-h-[48px] text-xs tracking-luxury uppercase hover:border-gold transition-colors inline-flex items-center"
              >
                Explore 3D Notes
              </Link>
            </div>
          </div>

          {/* Dedicated 3D Flacon Showcase Zone (Zero Text Overlap) */}
          <div className="lg:col-span-6 relative h-[320px] sm:h-[420px] lg:h-[560px] w-full border border-gold/15 bg-gradient-to-b from-[#0d0c0a] to-obsidian overflow-hidden">
            <HeroScene3D
              perfumeName={selectedNotesProduct?.name || "Bleu Intense"}
              liquidColor={selectedNotesProduct?.liquid_color_hex || "#DCE5EC"}
              slug={selectedNotesProduct?.slug || "blue-intense"}
              scrollProgress={scrollProgress}
            />
          </div>
        </div>
      </section>

      {/* ==================== SECTION 2: LUXURY SERVICE PROMISES ==================== */}
      <section className="relative z-10 border-y border-gold/25 bg-[#0d0c0a]">
        <div className="max-w-7xl mx-auto px-3 sm:px-8 grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-gold/20">
          {[
            { icon: "✧", title: "Free Shipping", detail: "On eligible orders" },
            { icon: "◇", title: "100% Authentic", detail: "Original fragrances" },
            { icon: "♧", title: "Luxury Packaging", detail: "Perfect for gifting" },
            { icon: "▣", title: "Secure Payments", detail: "Safe & encrypted" },
          ].map((item) => (
            <div key={item.title} className="flex items-center justify-center gap-2.5 sm:gap-3 py-4 sm:py-5 px-2.5 sm:px-6">
              <span className="font-serif text-xl sm:text-2xl text-gold shrink-0" aria-hidden="true">{item.icon}</span>
              <span className="min-w-0">
                <span className="block text-[11px] sm:text-xs tracking-wide text-ivory">{item.title}</span>
                <span className="block text-[10px] text-muted mt-0.5">{item.detail}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* ==================== SECTION 3: COLLECTION DISCOVERY ==================== */}
      <section className="bg-obsidian py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="text-center mb-9 sm:mb-12">
            <p className="text-[10px] tracking-[0.35em] uppercase text-gold mb-3">The AZRANCE Edit</p>
            <h2 className="font-serif text-3xl sm:text-4xl text-ivory tracking-wide">OUR COLLECTION</h2>
            <p className="text-xs sm:text-sm text-muted mt-3">Curated fragrances for every mood, moment and personality.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[
              { title: "MEN'S COLLECTION", subtitle: "Azure Breeze · Ice Way · Bleu Intense", image: "/images/azrance/products/blue-intense-1.jpg", href: "/collections?category=For%20Him" },
              { title: "WOMEN'S COLLECTION", subtitle: "Blush Royale · Way For Her · Midnight Addict · Edat Femme", image: "/images/azrance/products/blush-royale-1.jpg", href: "/collections?category=For%20Her" },
              { title: "UNISEX COLLECTION", subtitle: "Pelagic · Desert Gem · Dark Caravan · Rouge Aura", image: "/images/azrance/products/pelagic-1.jpg", href: "/collections?category=Unisex" },
              { title: "BEYOND THE BOUNDARIES", subtitle: "Our signature artisanal Eau De Parfum edit", image: "/images/azrance/products/royal-share-1.jpg", href: "/collections?collection=Beyond%20The%20Boundaries" },
            ].map((item) => (
              <Link key={item.title} href={item.href} className="group relative isolate min-h-[210px] sm:min-h-[245px] overflow-hidden border border-gold/30 bg-onyx">
                <Image src={item.image} alt={item.title} fill sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 25vw" className="object-cover transition-transform duration-700 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/45 to-black/10 group-hover:from-black/75 transition-colors" />
                <div className="absolute inset-y-0 left-0 flex flex-col justify-center p-5 sm:p-6 max-w-[82%]">
                  <h3 className="font-serif text-lg sm:text-xl tracking-wide text-ivory">{item.title}</h3>
                  <p className="text-[10px] sm:text-xs text-ivory/75 mt-2 leading-relaxed">{item.subtitle}</p>
                  <span className="inline-flex items-center gap-2 text-[9px] tracking-[0.2em] uppercase text-gold mt-5">Shop now <ArrowRight className="w-3.5 h-3.5" /></span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== SECTION 4: BRAND INTRODUCTION ==================== */}
      <section className="py-24 sm:py-32 border-t border-white/5 bg-onyx">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="lg:col-span-6 space-y-6"
          >
            <p className="text-xs tracking-[0.3em] uppercase text-gold">
              Where Every Scent Tells You a Story
            </p>
            <h2 className="font-serif text-4xl sm:text-6xl tracking-editorial text-ivory">
              BEYOND THE SCENT.
            </h2>
            <div className="w-16 h-px bg-gold/60" />
            <p className="text-base sm:text-lg text-ivory/80 leading-relaxed font-light">
              &ldquo;AZRANCE is more than a fragrance. It is an expression of strength,
              intention and individuality. Every composition tells a story and leaves an
              impression long after the moment has passed.&rdquo;
            </p>
            <p className="text-sm text-muted leading-relaxed">
              From crisp oceanic accords to nocturnal amber, saffron, and aged oud, every 50 ml
              Eau De Parfum flacon is composed in Mumbai for enduring presence.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="lg:col-span-6 relative aspect-[16/10] border border-gold/25 overflow-hidden bg-charcoal"
          >
            <Image
              src="/images/azrance/brand/azrance-banner.png"
              alt="AZRANCE Taha'if of Love Presentation"
              fill
              className="object-cover"
            />
          </motion.div>
        </div>
      </section>

      {/* ==================== SECTION 5: PRODUCT COLLECTION ==================== */}
      <section id="collection" className="py-24 sm:py-32 bg-obsidian border-t border-white/5">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-3">
              <p className="text-xs tracking-[0.3em] uppercase text-gold">
                The Curated House Catalogue
              </p>
              <h2 className="font-serif text-4xl sm:text-5xl text-ivory">
                A Fragrance That Feels Like You.
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { key: "All", label: "All" },
                { key: "For Him", label: "Fragrances for Him" },
                { key: "For Her", label: "Fragrances for Her" },
                { key: "Unisex", label: "Unisex Fragrances" },
                { key: "Best Sellers", label: "Best Sellers" },
                { key: "New Arrivals", label: "New Arrivals" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveFilter(tab.key)}
                  className={`px-4 py-2 text-[11px] tracking-luxury uppercase border transition-colors ${
                    activeFilter === tab.key
                      ? "bg-gold text-obsidian border-gold font-semibold"
                      : "border-white/15 text-ivory/75 hover:border-gold/50"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-6">
            {filteredProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </div>
      </section>

      {/* ==================== SECTION 6: THE ART OF FRAGRANCE — 3D NOTES ==================== */}
      <section id="olfactory-architecture" className="py-16 sm:py-28 bg-onyx border-t border-gold/20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <p className="text-xs tracking-[0.3em] uppercase text-gold flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5" />
                Olfactory Architecture
              </p>
              <h2 className="font-serif text-4xl sm:text-5xl text-ivory">
                THE ART OF FRAGRANCE
              </h2>
              <p className="text-sm text-muted">
                Select any AZRANCE creation below to explore its true three-tier pyramid in
                interactive 3D—from volatile top sparkles to deep resinous base accords.
              </p>
            </div>

            <div className="flex w-full lg:w-auto flex-col gap-1.5 min-w-0 lg:min-w-[260px]">
              <label
                htmlFor="notes-perfume-select"
                className="text-[10px] tracking-luxury uppercase text-gold"
              >
                Inspect Fragrance Composition
              </label>
              <select
                id="notes-perfume-select"
                value={selectedNotesProduct?.slug || ""}
                onChange={(e) => setNotesProductSlug(e.target.value)}
                className="bg-charcoal border border-gold/35 px-4 py-3 text-sm text-ivory focus:outline-none focus:border-gold"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.slug}>
                    {p.name} ({p.category} · {p.scent_family})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedNotesProduct && <InteractivePyramid product={selectedNotesProduct} show3D />}
        </div>
      </section>

      {/* ==================== SECTION 7: SIGNATURE FRAGRANCES ==================== */}
      <section className="py-24 sm:py-32 bg-obsidian border-t border-white/5">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-14">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <p className="text-xs tracking-[0.3em] uppercase text-gold">
              Beyond The Boundaries
            </p>
            <h2 className="font-serif text-4xl sm:text-5xl text-ivory">
              SIGNATURE FRAGRANCES
            </h2>
          </div>

          <div className="space-y-10">
            {signatureProducts.map((p, idx) => {
              const theme =
                ATMOSPHERE_STYLES[p.atmosphere_theme] || ATMOSPHERE_STYLES.amber;
              const price = p.variants[0]?.price ?? 799;
              return (
                <div
                  key={p.id}
                  className={`grid grid-cols-1 lg:grid-cols-12 border bg-gradient-to-br ${theme} overflow-hidden`}
                >
                  <div
                    className={`lg:col-span-5 relative aspect-[4/5] lg:aspect-auto min-h-[360px] ${
                      idx % 2 === 1 ? "lg:order-2" : ""
                    }`}
                  >
                    <Image
                      src={p.images[0]?.image_url || "/images/azrance/products/desert-gem-1.jpg"}
                      alt={p.name}
                      fill
                      className="object-cover"
                    />
                  </div>
                  <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-center space-y-5">
                    <div className="flex flex-wrap items-center gap-3 text-[11px] tracking-luxury uppercase text-gold">
                      <span>{p.collection_name}</span>
                      <span>·</span>
                      <span>{p.scent_family}</span>
                      <span>·</span>
                      <span>{p.category}</span>
                    </div>
                    <h3 className="font-serif text-4xl sm:text-5xl text-ivory">{p.name}</h3>
                    <p className="text-sm sm:text-base text-ivory/80 leading-relaxed">
                      {p.fragrance_story}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-white/10 text-xs">
                      <div>
                        <span className="block text-gold uppercase tracking-wider mb-1">
                          Top Notes
                        </span>
                        <span className="text-ivory/80">
                          {p.top_notes.map((n) => n.name).join(", ")}
                        </span>
                      </div>
                      <div>
                        <span className="block text-gold uppercase tracking-wider mb-1">
                          Heart Notes
                        </span>
                        <span className="text-ivory/80">
                          {p.heart_notes.map((n) => n.name).join(", ")}
                        </span>
                      </div>
                      <div>
                        <span className="block text-gold uppercase tracking-wider mb-1">
                          Base Notes
                        </span>
                        <span className="text-ivory/80">
                          {p.base_notes.map((n) => n.name).join(", ")}
                        </span>
                      </div>
                    </div>
                    {p.occasions && (
                      <p className="text-xs text-muted">
                        <span className="text-ivory/90 uppercase tracking-wider">Occasion:</span>{" "}
                        {p.occasions}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-4 pt-3">
                      <span className="font-serif text-3xl text-gold">₹{price.toFixed(0)}</span>
                      <Link
                        href={`/products/${p.slug}`}
                        className="border border-gold text-gold px-7 py-3 text-xs tracking-luxury uppercase hover:bg-gold hover:text-obsidian transition-colors inline-flex items-center gap-2"
                      >
                        Discover Fragrance
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ==================== SECTION 6: WHY AZRANCE ==================== */}
      <section className="py-24 sm:py-32 bg-onyx border-t border-white/5">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-14">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs tracking-[0.3em] uppercase text-gold">House Philosophy</p>
            <h2 className="font-serif text-4xl sm:text-5xl text-ivory">
              THE DIFFERENCE IS IN THE DETAILS.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: "01.",
                title: "PREMIUM COMPOSITION",
                body: "Every fragrance is thoughtfully balanced around fine perfumery accords, blending vibrant openings with structured woody and resinous bases.",
              },
              {
                num: "02.",
                title: "LASTING IMPRESSION",
                body: "The best fragrances don't shout—they stay. Designed to accompany you cleanly from morning intention into evening presence.",
              },
              {
                num: "03.",
                title: "DISTINCTIVE IDENTITY",
                body: "Clean, minimal, and purposeful flacons finished in crystal glass, obsidian matte black, and brushed champagne gold.",
              },
              {
                num: "04.",
                title: "ACCESSIBLE LUXURY",
                body: "Crafted in Eau De Parfum concentration so fine perfumery becomes an everyday ritual rather than a rare indulgence.",
              },
            ].map((pillar) => (
              <div
                key={pillar.num}
                className="p-7 bg-obsidian border border-gold/20 space-y-4 hover:border-gold/55 transition-colors"
              >
                <span className="font-serif text-3xl text-gold block">{pillar.num}</span>
                <h3 className="text-xs tracking-luxury uppercase text-ivory font-semibold">
                  {pillar.title}
                </h3>
                <p className="text-sm text-muted leading-relaxed">{pillar.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== SECTION 7: THE AZRANCE EXPERIENCE ==================== */}
      <section className="relative py-28 sm:py-40 overflow-hidden border-t border-gold/20">
        <Image
          src="/images/azrance/brand/our-values.png"
          alt="The AZRANCE Experience"
          fill
          className="object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-obsidian via-obsidian/65 to-obsidian" />
        <div className="relative z-10 max-w-4xl mx-auto px-5 sm:px-8 text-center space-y-6">
          <p className="text-xs tracking-[0.35em] uppercase text-gold">
            The AZRANCE Experience
          </p>
          <h2 className="font-serif text-4xl sm:text-6xl leading-tight text-ivory">
            NOT JUST A FRAGRANCE.
            <br />
            <span className="text-gold">YOUR SIGNATURE.</span>
          </h2>
          <p className="text-base text-ivory/80 max-w-2xl mx-auto leading-relaxed">
            Whether worn as an everyday mark of quiet confidence or reserved for moments that
            matter, Taha&apos;if of Love captures the gift of memory in every spray.
          </p>
          <div className="pt-2">
            <Link
              href="/collections"
              className="inline-block bg-gold text-obsidian px-9 py-4 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light transition-colors"
            >
              Find Your Signature
            </Link>
          </div>
        </div>
      </section>

      {/* ==================== SECTION 8: CUSTOMER REVIEWS ==================== */}
      <section className="py-24 sm:py-28 bg-onyx border-t border-white/5">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs tracking-[0.3em] uppercase text-gold">Verified Impressions</p>
              <h2 className="font-serif text-4xl text-ivory">CLIENT REVIEWS</h2>
            </div>
            <Link
              href="/collections"
              className="text-xs tracking-luxury uppercase text-gold hover:underline"
            >
              Share Your Review on Any Fragrance →
            </Link>
          </div>

          {featuredReviews.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {featuredReviews.map((rev) => (
                <div key={rev.id} className="p-6 bg-obsidian border border-gold/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex gap-1 text-gold">
                      {Array.from({ length: rev.rating }).map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-gold" />
                      ))}
                    </div>
                    {rev.is_verified_purchase && (
                      <span className="text-[10px] tracking-wider uppercase text-gold border border-gold/30 px-2 py-0.5">
                        Verified Purchase
                      </span>
                    )}
                  </div>
                  <h4 className="font-serif text-xl text-ivory">{rev.title}</h4>
                  <p className="text-sm text-ivory/75 leading-relaxed">{rev.body}</p>
                  <div className="pt-2 border-t border-white/10 text-xs text-muted flex justify-between">
                    <span>{rev.author_name}</span>
                    <Link href={`/products/${rev.product_slug}`} className="text-gold hover:underline">
                      {rev.product_name}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-10 bg-obsidian border border-gold/20 text-center space-y-3">
              <p className="font-serif text-2xl text-ivory">
                Authentic Client Reviews — Moderated &amp; Verified
              </p>
              <p className="text-sm text-muted max-w-xl mx-auto">
                AZRANCE publishes only genuine customer reviews submitted on our platform (with
                Verified Purchase badges automatically tied to confirmed orders). Be among the
                first to share your impression on any fragrance page.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* ==================== SECTION 9: NEWSLETTER ==================== */}
      <section className="py-24 bg-obsidian border-t border-gold/20">
        <div className="max-w-2xl mx-auto px-5 sm:px-8 text-center space-y-6">
          <p className="text-xs tracking-[0.3em] uppercase text-gold">Private Atelier List</p>
          <h2 className="font-serif text-4xl sm:text-5xl text-ivory">
            BE THE FIRST TO DISCOVER.
          </h2>
          <p className="text-sm text-muted">
            Receive early access to new Eau De Parfum compositions and private house announcements.
          </p>
          <form onSubmit={handleNewsletter} className="flex flex-col sm:flex-row gap-3 pt-2">
            <input
              type="email"
              required
              value={newsletterEmail}
              onChange={(e) => setNewsletterEmail(e.target.value)}
              placeholder="Enter your email address"
              className="flex-1 bg-charcoal border border-gold/30 px-5 py-4 text-sm text-ivory placeholder:text-muted focus:outline-none focus:border-gold"
            />
            <button
              type="submit"
              disabled={newsletterBusy}
              className="bg-gold text-obsidian px-8 py-4 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light transition-colors disabled:opacity-60"
            >
              {newsletterBusy ? "Subscribing..." : "Subscribe"}
            </button>
          </form>
          {newsletterMsg && <p className="text-xs text-gold">{newsletterMsg}</p>}
        </div>
      </section>
    </div>
  );
}
