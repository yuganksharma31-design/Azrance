"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { Minus, Plus, Trash2, X } from "lucide-react";
import { useCartStore } from "@/lib/cart-store";

export function CartDrawer() {
  const { cart, drawerOpen, setDrawerOpen, updateItem, removeItem, loading } = useCartStore();

  if (!drawerOpen) return null;

  const items = cart?.items ?? [];
  const subtotal = cart?.subtotal ?? 0;
  const freeThreshold = cart?.free_shipping_threshold ?? 0;
  const remainingForFree = freeThreshold > 0 ? Math.max(0, freeThreshold - subtotal) : 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        onClick={() => setDrawerOpen(false)}
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
      />

      {/* Panel */}
      <aside className="relative z-10 w-full max-w-md bg-onyx border-l border-gold/25 h-full flex flex-col text-ivory">
        <div className="flex items-center justify-between px-6 py-5 border-b border-gold/20">
          <div>
            <h2 className="font-serif text-2xl tracking-editorial">Your Bag</h2>
            <p className="text-xs text-muted">
              {cart?.item_count ?? 0} {(cart?.item_count ?? 0) === 1 ? "item" : "items"}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close shopping bag"
            onClick={() => setDrawerOpen(false)}
            className="p-2 text-muted hover:text-gold transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free shipping progress */}
        <div className="px-6 py-3 bg-charcoal/60 border-b border-white/5 text-xs">
          {remainingForFree > 0 ? (
            <p className="text-ivory/80">
              Add <span className="text-gold font-medium">₹{remainingForFree.toFixed(0)}</span> more
              for complimentary insured shipping across India.
            </p>
          ) : (
            <p className="text-gold">Complimentary insured shipping included on all orders (+₹49 for COD).</p>
          )}
        </div>

        {/* Items */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {items.length === 0 ? (
            <div className="py-20 text-center space-y-4">
              <p className="font-serif text-xl text-ivory/80">Your bag is currently empty.</p>
              <p className="text-xs text-muted">
                Explore AZRANCE Eau De Parfum compositions to find your signature.
              </p>
              <Link
                href="/collections"
                onClick={() => setDrawerOpen(false)}
                className="inline-block border border-gold text-gold px-6 py-2.5 text-xs tracking-luxury uppercase hover:bg-gold hover:text-obsidian transition-colors"
              >
                Explore Collection
              </Link>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex gap-4 pb-5 border-b border-white/10"
              >
                <div className="relative w-20 h-24 bg-charcoal border border-gold/20 shrink-0 overflow-hidden">
                  {item.image_url && (
                    <Image
                      src={item.image_url}
                      alt={item.product_name}
                      fill
                      className="object-cover"
                    />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/products/${item.product_slug}`}
                      onClick={() => setDrawerOpen(false)}
                      className="font-serif text-lg text-ivory hover:text-gold truncate"
                    >
                      {item.product_name}
                    </Link>
                    <button
                      type="button"
                      aria-label={`Remove ${item.product_name}`}
                      onClick={() => removeItem(item.id)}
                      className="text-muted hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-muted mt-0.5">
                    {item.category} · {item.size_label}
                  </p>
                  {item.all_variants && item.all_variants.length > 1 && (
                    <select
                      aria-label="Change size"
                      value={item.variant_id}
                      onChange={(e) =>
                        updateItem(item.id, item.quantity, Number(e.target.value))
                      }
                      className="mt-2 bg-charcoal border border-gold/20 text-xs px-2 py-1 text-ivory"
                    >
                      {item.all_variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.size_label} — ₹{v.price}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex items-center justify-between mt-3">
                    <div className="inline-flex items-center border border-gold/25 bg-charcoal">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => updateItem(item.id, item.quantity - 1)}
                        className="px-2.5 py-1 text-ivory/80 hover:text-gold"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-3 text-xs">{item.quantity}</span>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => updateItem(item.id, item.quantity + 1)}
                        className="px-2.5 py-1 text-ivory/80 hover:text-gold"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="text-sm text-gold font-medium">
                      ₹{item.line_total.toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="p-6 border-t border-gold/20 bg-obsidian space-y-4">
            <div className="flex justify-between text-sm">
              <span className="text-muted">Subtotal (incl. GST)</span>
              <span className="text-ivory font-medium">₹{subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-xs text-muted">
              <span>Estimated Shipping</span>
              <span>
                {cart?.estimated_shipping === 0
                  ? "Complimentary"
                  : `₹${(cart?.estimated_shipping ?? 79).toFixed(2)}`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <Link
                href="/cart"
                onClick={() => setDrawerOpen(false)}
                className="text-center border border-gold/40 py-3 text-xs tracking-luxury uppercase text-ivory hover:border-gold transition-colors"
              >
                View Bag
              </Link>
              <Link
                href="/checkout"
                onClick={() => setDrawerOpen(false)}
                className="text-center bg-gold text-obsidian py-3 text-xs tracking-luxury uppercase font-medium hover:bg-gold-light transition-colors"
              >
                Checkout
              </Link>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
