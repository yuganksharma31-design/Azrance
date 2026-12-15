"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useCartStore } from "@/lib/cart-store";
import { apiFetch, getOrCreateCartSession } from "@/lib/api";

export default function CartPage() {
  const { cart, fetchCart, updateItem, removeItem, applyCoupon, removeCoupon, loading } =
    useCartStore();
  const [couponInput, setCouponInput] = useState("");
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [quote, setQuote] = useState<{
    subtotal: number;
    discount_amount: number;
    tax_amount: number;
    shipping_charge: number;
    total_amount: number;
  } | null>(null);

  useEffect(() => {
    fetchCart();
  }, [fetchCart]);

  useEffect(() => {
    async function loadQuote() {
      if (!cart || cart.items.length === 0) {
        setQuote(null);
        return;
      }
      try {
        const res = await apiFetch<any>("/checkout/quote", {
          method: "POST",
          body: JSON.stringify({
            session_token: getOrCreateCartSession(),
            payment_method: "razorpay",
            coupon_code: cart.coupon_code,
          }),
        });
        setQuote(res);
      } catch {
        // ignore
      }
    }
    loadQuote();
  }, [cart]);

  async function handleCoupon(e: React.FormEvent) {
    e.preventDefault();
    setCouponMsg(null);
    try {
      await applyCoupon(couponInput);
      setCouponMsg("Coupon applied.");
      setCouponInput("");
    } catch (err) {
      setCouponMsg(err instanceof Error ? err.message : "Invalid coupon");
    }
  }

  const items = cart?.items ?? [];

  return (
    <div className="pt-32 pb-24 bg-obsidian min-h-screen text-ivory">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="border-b border-gold/20 pb-6">
          <p className="text-xs tracking-[0.3em] uppercase text-gold">Shopping Bag</p>
          <h1 className="font-serif text-4xl sm:text-5xl mt-1">Your Selection</h1>
        </div>

        {items.length === 0 ? (
          <div className="py-20 text-center space-y-5 bg-onyx border border-white/10">
            <p className="font-serif text-2xl">Your AZRANCE bag is empty.</p>
            <Link
              href="/collections"
              className="inline-block bg-gold text-obsidian px-8 py-3.5 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light"
            >
              Explore Fragrances
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-8 space-y-4">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="p-5 bg-onyx border border-white/10 flex flex-col sm:flex-row gap-5 items-start sm:items-center"
                >
                  <div className="relative w-24 h-28 bg-charcoal border border-gold/20 shrink-0">
                    {item.image_url && (
                      <Image src={item.image_url} alt={item.product_name} fill className="object-cover" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1">
                    <Link
                      href={`/products/${item.product_slug}`}
                      className="font-serif text-2xl hover:text-gold"
                    >
                      {item.product_name}
                    </Link>
                    <p className="text-xs text-muted">
                      {item.category} · {item.size_label} · SKU: {item.sku}
                    </p>
                    <p className="text-sm text-gold">₹{item.unit_price.toFixed(2)} each</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="inline-flex items-center border border-gold/25 bg-charcoal">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => updateItem(item.id, item.quantity - 1)}
                        className="px-3 py-2 hover:text-gold"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-4 text-sm">{item.quantity}</span>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => updateItem(item.id, item.quantity + 1)}
                        className="px-3 py-2 hover:text-gold"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="w-24 text-right font-medium">₹{item.line_total.toFixed(2)}</p>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="text-muted hover:text-red-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="lg:col-span-4 p-6 bg-onyx border border-gold/25 h-fit space-y-5">
              <h2 className="font-serif text-2xl border-b border-white/10 pb-3">Order Summary</h2>

              <form onSubmit={handleCoupon} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Promo code (e.g. AZRANCE10)"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  className="flex-1 bg-charcoal border border-white/15 px-3 py-2.5 text-xs text-ivory"
                />
                <button
                  type="submit"
                  className="border border-gold/40 px-4 text-xs uppercase tracking-wider text-gold hover:bg-gold hover:text-obsidian"
                >
                  Apply
                </button>
              </form>
              {cart?.coupon_code && (
                <div className="flex items-center justify-between text-xs text-gold">
                  <span>Applied: {cart.coupon_code}</span>
                  <button type="button" onClick={removeCoupon} className="underline">
                    Remove
                  </button>
                </div>
              )}
              {couponMsg && <p className="text-xs text-gold">{couponMsg}</p>}

              <div className="space-y-2.5 text-sm border-t border-white/10 pt-4">
                <div className="flex justify-between">
                  <span className="text-muted">Subtotal</span>
                  <span>₹{(quote?.subtotal ?? cart?.subtotal ?? 0).toFixed(2)}</span>
                </div>
                {(quote?.discount_amount ?? 0) > 0 && (
                  <div className="flex justify-between text-gold">
                    <span>Discount</span>
                    <span>−₹{quote!.discount_amount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-muted">
                  <span>Included GST (18%)</span>
                  <span>₹{(quote?.tax_amount ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Shipping</span>
                  <span>
                    {(quote?.shipping_charge ?? cart?.estimated_shipping ?? 0) === 0
                      ? "Complimentary"
                      : `₹${(quote?.shipping_charge ?? cart?.estimated_shipping ?? 79).toFixed(2)}`}
                  </span>
                </div>
                <div className="flex justify-between text-lg font-medium border-t border-white/10 pt-3 text-gold">
                  <span>Total</span>
                  <span>
                    ₹
                    {(
                      quote?.total_amount ??
                      (cart?.subtotal ?? 0) + (cart?.estimated_shipping ?? 0)
                    ).toFixed(2)}
                  </span>
                </div>
              </div>

              <Link
                href="/checkout"
                className="block w-full text-center bg-gold text-obsidian py-4 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light"
              >
                Proceed to Checkout
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
