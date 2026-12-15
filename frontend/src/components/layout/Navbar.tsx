"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Menu, Search, ShoppingBag, User, X } from "lucide-react";
import { useCartStore } from "@/lib/cart-store";

export function Navbar() {
  const { cart, fetchCart, setDrawerOpen } = useCartStore();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    fetchCart();
    const onScroll = () => setScrolled(window.scrollY > 36);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [fetchCart]);

  const itemCount = cart?.item_count ?? 0;

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-500 ${
          scrolled
            ? "bg-obsidian/95 backdrop-blur-md border-b border-gold/20 py-2.5 sm:py-3"
            : "bg-gradient-to-b from-obsidian/95 via-obsidian/65 to-transparent py-3 sm:py-5"
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-8 flex items-center justify-between gap-1.5 sm:gap-2">
          {/* Mobile menu toggle */}
          <button
            type="button"
            aria-label="Open navigation menu"
            onClick={() => setMobileOpen(true)}
            className="lg:hidden shrink-0 grid place-items-center w-10 h-10 -ml-1 text-ivory/90 hover:text-gold transition-colors"
          >
            <Menu className="w-6 h-6" />
          </button>

          {/* Left Nav */}
          <nav className="hidden lg:flex items-center gap-6 text-xs tracking-luxury uppercase text-ivory/80">
            <Link href="/collections?category=For%20Him" className="hover:text-gold transition-colors">
              Men&apos;s
            </Link>
            <Link href="/collections?category=For%20Her" className="hover:text-gold transition-colors">
              Women&apos;s
            </Link>
            <Link href="/collections?category=Unisex" className="hover:text-gold transition-colors">
              Unisex
            </Link>
            <Link
              href="/collections?collection=Beyond%20The%20Boundaries"
              className="hover:text-gold transition-colors"
            >
              Signature
            </Link>
            <Link href="/about" className="hover:text-gold transition-colors">
              Our Story
            </Link>
          </nav>

          {/* Centered Brand Logo */}
          <Link href="/" className="flex min-w-0 flex-1 sm:flex-initial items-center justify-center gap-1.5 sm:gap-2 group">
            <div className="relative w-7 h-7 sm:w-9 sm:h-9 shrink-0 overflow-hidden border border-gold/30">
              <Image
                src="/images/azrance/brand/logo.jpg"
                alt="AZRANCE — Taha'if of Love"
                fill
                className="object-cover"
              />
            </div>
            <div className="text-left">
              <span className="block font-serif text-base sm:text-2xl tracking-[0.13em] sm:tracking-[0.26em] text-ivory group-hover:text-gold transition-colors">
                AZRANCE
              </span>
              <span className="block text-[7px] sm:text-[9px] tracking-[0.14em] sm:tracking-[0.28em] uppercase text-gold/80 whitespace-nowrap">
                Taha&apos;if of Love
              </span>
            </div>
          </Link>

          {/* Right Actions */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-6">
            <Link
              href="/collections"
              aria-label="Search fragrances"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs tracking-luxury uppercase text-ivory/80 hover:text-gold transition-colors"
            >
              <Search className="w-4 h-4" />
              <span className="hidden md:inline">Explore</span>
            </Link>
            <Link
              href="/contact"
              className="hidden lg:inline-block text-xs tracking-luxury uppercase text-ivory/80 hover:text-gold transition-colors"
            >
              Contact
            </Link>
            <Link
              href="/account"
              aria-label="Customer account"
              className="grid place-items-center w-9 h-10 text-ivory/80 hover:text-gold transition-colors"
            >
              <User className="w-5 h-5 sm:w-4 sm:h-4" />
            </Link>
            <button
              type="button"
              aria-label="Open shopping bag"
              onClick={() => setDrawerOpen(true)}
              className="relative grid place-items-center w-9 h-10 text-xs tracking-luxury uppercase text-ivory hover:text-gold transition-colors sm:flex sm:w-auto sm:gap-1.5 sm:p-1"
            >
              <ShoppingBag className="w-5 h-5 sm:w-4 sm:h-4" />
              <span className="hidden sm:inline">Bag</span>
              {itemCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-semibold bg-gold text-obsidian">
                  {itemCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fullscreen Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 bg-obsidian/98 backdrop-blur-xl flex flex-col overflow-y-auto overscroll-contain p-5 sm:p-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between border-b border-gold/20 pb-4">
            <span className="font-serif text-2xl tracking-[0.25em] text-gold">AZRANCE</span>
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileOpen(false)}
              className="p-2 text-ivory hover:text-gold"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
          <nav className="flex flex-col gap-4 mt-6 font-serif text-xl sm:text-2xl tracking-editorial text-ivory">
            <form action="/collections" method="GET" onSubmit={() => setMobileOpen(false)} className="flex gap-2 pb-2">
              <input
                type="search"
                name="search"
                placeholder="Search perfumes or notes..."
                aria-label="Search perfumes or notes"
                className="flex-1 bg-charcoal border border-gold/30 px-3.5 py-2.5 text-sm font-sans text-ivory placeholder:text-muted focus:outline-none focus:border-gold"
              />
              <button
                type="submit"
                className="bg-gold text-obsidian px-4 py-2.5 text-xs font-sans tracking-luxury uppercase font-semibold"
              >
                Go
              </button>
            </form>
            <Link href="/" onClick={() => setMobileOpen(false)} className="hover:text-gold">
              Home
            </Link>
            <Link href="/collections" onClick={() => setMobileOpen(false)} className="hover:text-gold">
              All Fragrances
            </Link>
            <Link
              href="/collections?category=For%20Him"
              onClick={() => setMobileOpen(false)}
              className="hover:text-gold"
            >
              For Him
            </Link>
            <Link
              href="/collections?category=For%20Her"
              onClick={() => setMobileOpen(false)}
              className="hover:text-gold"
            >
              For Her
            </Link>
            <Link
              href="/collections?category=Unisex"
              onClick={() => setMobileOpen(false)}
              className="hover:text-gold"
            >
              Unisex Collection
            </Link>
            <Link
              href="/collections?collection=Beyond%20The%20Boundaries"
              onClick={() => setMobileOpen(false)}
              className="hover:text-gold"
            >
              Beyond The Boundaries
            </Link>
            <Link href="/about" onClick={() => setMobileOpen(false)} className="hover:text-gold">
              About AZRANCE
            </Link>
            <Link href="/contact" onClick={() => setMobileOpen(false)} className="hover:text-gold">
              Contact Us
            </Link>
            <Link href="/account" onClick={() => setMobileOpen(false)} className="hover:text-gold">
              My Account & Orders
            </Link>
          </nav>
          <div className="mt-auto pt-6 border-t border-gold/20 text-xs text-muted space-y-1">
            <p>Malad West, Mumbai — 400095</p>
            <p>shab@azrance.com · +91 7208381956</p>
          </div>
        </div>
      )}
    </>
  );
}
