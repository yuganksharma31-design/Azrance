"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { apiFetch } from "@/lib/api";

export function Footer() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubscribe(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setMsg(null);
    try {
      const res = await apiFetch<{ message: string }>("/newsletter/subscribe", {
        method: "POST",
        body: JSON.stringify({ email, source: "footer" }),
      });
      setMsg(res.message);
      setEmail("");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Subscription failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <footer className="bg-obsidian border-t border-gold/20 text-ivory/80 pt-20 pb-12">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12">
        {/* Brand Column */}
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="relative w-12 h-12 border border-gold/30 overflow-hidden">
              <Image
                src="/images/azrance/brand/logo.jpg"
                alt="AZRANCE Logo"
                fill
                className="object-cover"
              />
            </div>
            <div>
              <h3 className="font-serif text-2xl tracking-[0.22em] text-ivory">AZRANCE</h3>
              <p className="text-[10px] tracking-[0.25em] uppercase text-gold">
                Taha&apos;if of Love
              </p>
            </div>
          </div>
          <p className="text-sm leading-relaxed text-muted">
            Azrance — A Fragrance That Feels Like You. Premium Eau De Parfum fragrances
            crafted to express personality, strength, and individuality.
          </p>
          <div className="text-xs text-muted space-y-1 pt-2">
            <p>Malad West, Mumbai, Maharashtra – 400095</p>
            <p>Mon – Sat: 10:00 AM – 10:00 PM</p>
            <p>
              <a href="mailto:shab@azrance.com" className="hover:text-gold transition-colors">
                shab@azrance.com
              </a>{" "}
              ·{" "}
              <a href="tel:+917208381956" className="hover:text-gold transition-colors">
                +91 7208381956
              </a>
            </p>
          </div>
        </div>

        {/* Shop Links */}
        <div>
          <h4 className="text-xs tracking-luxury uppercase text-gold mb-5">Collection</h4>
          <ul className="space-y-3 text-sm text-ivory/75">
            <li>
              <Link href="/collections" className="hover:text-gold transition-colors">
                All Fragrances
              </Link>
            </li>
            <li>
              <Link
                href="/collections?category=For%20Him"
                className="hover:text-gold transition-colors"
              >
                Fragrances for Him
              </Link>
            </li>
            <li>
              <Link
                href="/collections?category=For%20Her"
                className="hover:text-gold transition-colors"
              >
                Fragrances for Her
              </Link>
            </li>
            <li>
              <Link
                href="/collections?category=Unisex"
                className="hover:text-gold transition-colors"
              >
                Unisex Fragrances
              </Link>
            </li>
            <li>
              <Link
                href="/collections?collection=Beyond%20The%20Boundaries"
                className="hover:text-gold transition-colors"
              >
                Beyond The Boundaries
              </Link>
            </li>
            <li>
              <Link
                href="/collections?bestseller=true"
                className="hover:text-gold transition-colors"
              >
                Best Sellers
              </Link>
            </li>
          </ul>
        </div>

        {/* House & Policies */}
        <div>
          <h4 className="text-xs tracking-luxury uppercase text-gold mb-5">House &amp; Policies</h4>
          <ul className="space-y-3 text-sm text-ivory/75">
            <li>
              <Link href="/about" className="hover:text-gold transition-colors">
                About Us
              </Link>
            </li>
            <li>
              <Link href="/contact" className="hover:text-gold transition-colors">
                Contact Us
              </Link>
            </li>
            <li>
              <Link href="/policies/shipping" className="hover:text-gold transition-colors">
                Shipping Policy
              </Link>
            </li>
            <li>
              <Link href="/policies/refund" className="hover:text-gold transition-colors">
                Returns &amp; Refunds
              </Link>
            </li>
            <li>
              <Link href="/policies/privacy" className="hover:text-gold transition-colors">
                Privacy Policy
              </Link>
            </li>
            <li>
              <Link href="/policies/terms" className="hover:text-gold transition-colors">
                Terms &amp; Conditions
              </Link>
            </li>
            <li>
              <a
                href="https://instagram.com/azrance_perfume"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gold transition-colors"
              >
                Instagram (@azrance_perfume)
              </a>
            </li>
          </ul>
        </div>

        {/* Newsletter */}
        <div>
          <h4 className="text-xs tracking-luxury uppercase text-gold mb-5">
            Private Newsletter
          </h4>
          <p className="text-sm text-muted mb-4">
            Be the first to discover limited releases and private atelier dispatches.
          </p>
          <form onSubmit={handleSubscribe} className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Your email address"
              className="w-full bg-charcoal border border-gold/25 px-4 py-3 text-sm text-ivory placeholder:text-muted focus:outline-none focus:border-gold"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gold text-obsidian py-3 text-xs tracking-luxury uppercase font-medium hover:bg-gold-light transition-colors disabled:opacity-60"
            >
              {loading ? "Joining..." : "Join Private List"}
            </button>
          </form>
          {msg && <p className="text-xs text-gold mt-3">{msg}</p>}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 mt-16 pt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted">
        <p>© {new Date().getFullYear()} AZRANCE — Taha&apos;if of Love. All rights reserved.</p>
        <div className="flex items-center gap-6">
          <span>Mumbai, India</span>
          <Link href="/admin" className="hover:text-gold transition-colors">
            Atelier Admin
          </Link>
        </div>
      </div>
    </footer>
  );
}
