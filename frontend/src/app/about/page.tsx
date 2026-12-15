import React from "react";
import Image from "next/image";
import Link from "next/link";

export const metadata = {
  title: "About AZRANCE — Taha'if of Love",
  description:
    "Discover the story, craftsmanship, and accessible luxury philosophy of AZRANCE Mumbai.",
};

export default function AboutPage() {
  return (
    <div className="pt-32 pb-24 bg-obsidian min-h-screen text-ivory">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs tracking-[0.3em] uppercase text-gold">
              Taha&apos;if of Love · The Gift of Love, Captured in Every Fragrance
            </p>
            <h1 className="font-serif text-5xl sm:text-6xl text-ivory">About AZRANCE</h1>
            <p className="text-base text-ivory/80 leading-relaxed">
              At AZRANCE, we believe exceptional fragrances should be experienced by everyone—not
              just a select few. Our vision is to make premium-inspired Eau De Parfum creations
              accessible without compromising on quality, balance, or craftsmanship.
            </p>
            <p className="text-sm text-muted leading-relaxed">
              Founded in Mumbai with a passion for fine perfumery, AZRANCE curates compositions
              inspired by some of the world&apos;s most admired olfactory profiles—from crisp
              citrus and marine breezes to deep amber, saffron, leather, and agarwood.
            </p>
          </div>
          <div className="lg:col-span-6 relative aspect-[16/10] border border-gold/25 overflow-hidden">
            <Image
              src="/images/azrance/brand/tahaif-of-love-wide.jpg"
              alt="AZRANCE Taha'if of Love"
              fill
              className="object-cover"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 border-t border-white/10 pt-14">
          {[
            {
              title: "Quality Over Shortcuts",
              desc: "Carefully crafted using high-quality fragrance oils and thoughtfully balanced compositions.",
            },
            {
              title: "Simplicity With Meaning",
              desc: "Luxury doesn't need to be loud. Clean crystal glass, obsidian black, and brushed gold.",
            },
            {
              title: "Lasting Impression",
              desc: "The best fragrances don't shout. They stay.",
            },
            {
              title: "Authenticity",
              desc: "Created for individuals who value genuine quality and personal expression.",
            },
          ].map((v) => (
            <div key={v.title} className="p-6 bg-onyx border border-gold/20 space-y-2">
              <h2 className="font-serif text-2xl text-gold">{v.title}</h2>
              <p className="text-sm text-muted leading-relaxed">{v.desc}</p>
            </div>
          ))}
        </div>

        <div className="p-8 bg-onyx border border-gold/25 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1 text-sm">
            <p className="text-xs tracking-luxury uppercase text-gold">Mumbai Atelier</p>
            <p className="text-ivory">Malad West, Mumbai, Maharashtra – 400095, India</p>
            <p className="text-muted">
              Mon – Sat: 10:00 AM – 10:00 PM · shab@azrance.com · +91 7208381956 · @azrance_perfume
            </p>
          </div>
          <Link
            href="/collections"
            className="bg-gold text-obsidian px-8 py-3.5 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light"
          >
            Explore Collection
          </Link>
        </div>
      </div>
    </div>
  );
}
