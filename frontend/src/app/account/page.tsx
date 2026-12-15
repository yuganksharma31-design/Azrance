"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Heart, MapPin, Package, Plus, Trash2, User } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";

export default function AccountPage() {
  const [token, setToken] = useState<string | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [profile, setProfile] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [wishlist, setWishlist] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Profile edit state
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);

  // New Address state
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrForm, setAddrForm] = useState({
    full_name: "",
    phone: "",
    house_building: "",
    street: "",
    landmark: "",
    city: "",
    state: "",
    pincode: "",
    is_default: true,
  });

  useEffect(() => {
    const saved = window.localStorage.getItem("azrance_customer_token");
    if (saved) {
      setToken(saved);
      loadAccount(saved);
    } else {
      // Also check Supabase SSR cookie session
      loadAccount(null);
    }
  }, []);

  async function loadAccount(t: string | null) {
    try {
      const [p, o, w] = await Promise.all([
        apiFetch<any>("/auth/me", {}, t),
        apiFetch<{ orders: any[] }>("/auth/orders", {}, t),
        apiFetch<{ items: any[] }>("/auth/wishlist", {}, t).catch(() => ({ items: [] })),
      ]);
      setProfile(p);
      setEditName(p.full_name || "");
      setEditPhone(p.phone || "");
      setWhatsappOptIn(Boolean(p.whatsapp_opt_in));
      setOrders(o.orders || []);
      setWishlist(w.items || []);
      if (!t) setToken("cookie-session");
    } catch {
      if (t) {
        window.localStorage.removeItem("azrance_customer_token");
      }
      setToken(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
      const body =
        mode === "login"
          ? { email, password }
          : { email, password, full_name: fullName, phone };
      const res = await apiFetch<{ access_token: string }>(endpoint, {
        method: "POST",
        body: JSON.stringify(body),
      });
      window.localStorage.setItem("azrance_customer_token", res.access_token);
      setToken(res.access_token);
      await loadAccount(res.access_token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    }
  }

  async function handleSignOut() {
    window.localStorage.removeItem("azrance_customer_token");
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // ignore
    }
    setToken(null);
    setProfile(null);
    setOrders([]);
    setWishlist([]);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setToast(null);
    try {
      const tok = token === "cookie-session" ? null : token;
      await apiFetch(
        "/auth/me",
        {
          method: "PATCH",
          body: JSON.stringify({
            full_name: editName,
            phone: editPhone,
            whatsapp_opt_in: whatsappOptIn,
          }),
        },
        tok
      );
      setToast("Profile updated.");
      await loadAccount(tok);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not update profile");
    }
  }

  async function handleAddAddress(e: React.FormEvent) {
    e.preventDefault();
    setToast(null);
    try {
      const tok = token === "cookie-session" ? null : token;
      await apiFetch(
        "/auth/addresses",
        {
          method: "POST",
          body: JSON.stringify({
            ...addrForm,
            full_name: addrForm.full_name || profile?.full_name,
            phone: addrForm.phone || profile?.phone,
          }),
        },
        tok
      );
      setShowAddrForm(false);
      setAddrForm({
        full_name: "",
        phone: "",
        house_building: "",
        street: "",
        landmark: "",
        city: "",
        state: "",
        pincode: "",
        is_default: true,
      });
      setToast("Delivery address saved.");
      await loadAccount(tok);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Failed to save address");
    }
  }

  async function handleDeleteAddress(id: number) {
    const tok = token === "cookie-session" ? null : token;
    await apiFetch(`/auth/addresses/${id}`, { method: "DELETE" }, tok);
    await loadAccount(tok);
  }

  if (!token) {
    return (
      <div className="pt-36 pb-24 bg-obsidian min-h-screen text-ivory flex items-center justify-center px-5">
        <div className="w-full max-w-md p-8 bg-onyx border border-gold/25 space-y-6">
          <div className="text-center space-y-2">
            <p className="text-xs tracking-[0.3em] uppercase text-gold">AZRANCE Member Access</p>
            <h1 className="font-serif text-4xl">
              {mode === "login" ? "Sign In" : "Create Account"}
            </h1>
          </div>

          <div className="grid grid-cols-2 border border-gold/25">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={`py-2.5 text-xs uppercase tracking-luxury ${
                mode === "login" ? "bg-gold text-obsidian font-semibold" : "text-muted"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={`py-2.5 text-xs uppercase tracking-luxury ${
                mode === "register" ? "bg-gold text-obsidian font-semibold" : "text-muted"
              }`}
            >
              Register
            </button>
          </div>

          {error && <p className="text-xs text-red-300">{error}</p>}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
                />
                <input
                  type="tel"
                  placeholder="Phone Number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
                />
              </>
            )}
            <input
              type="email"
              required
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Password (min 8 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
            />
            <button
              type="submit"
              className="w-full bg-gold text-obsidian py-3.5 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light"
            >
              {mode === "login" ? "Sign In" : "Create Account"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-32 pb-24 bg-obsidian min-h-screen text-ivory">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gold/20 pb-6">
          <div>
            <p className="text-xs tracking-[0.3em] uppercase text-gold">Member Profile</p>
            <h1 className="font-serif text-4xl mt-1">{profile?.full_name || "Welcome"}</h1>
            <p className="text-xs text-muted mt-1">{profile?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="border border-gold/40 px-5 py-2 text-xs uppercase tracking-luxury hover:border-gold w-fit"
          >
            Sign Out
          </button>
        </div>

        {toast && (
          <div className="p-3 bg-charcoal border border-gold/40 text-xs text-gold flex justify-between">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)}>Dismiss</button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Profile Settings */}
          <form onSubmit={handleSaveProfile} className="lg:col-span-5 p-6 bg-onyx border border-white/10 space-y-4 h-fit">
            <h2 className="font-serif text-2xl flex items-center gap-2">
              <User className="w-4 h-4 text-gold" />
              Profile &amp; Preferences
            </h2>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-muted uppercase">Full Name</span>
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-charcoal border border-white/15 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-muted uppercase">Phone</span>
                <input
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full bg-charcoal border border-white/15 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={whatsappOptIn}
                  onChange={(e) => setWhatsappOptIn(e.target.checked)}
                  className="accent-gold"
                />
                <span>Receive order &amp; delivery updates via WhatsApp</span>
              </label>
            </div>
            <button
              type="submit"
              className="bg-gold text-obsidian px-5 py-2.5 text-xs uppercase tracking-luxury font-semibold hover:bg-gold-light"
            >
              Save Profile
            </button>
          </form>

          {/* Saved Addresses */}
          <div className="lg:col-span-7 p-6 bg-onyx border border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl flex items-center gap-2">
                <MapPin className="w-4 h-4 text-gold" />
                Saved Addresses
              </h2>
              <button
                type="button"
                onClick={() => setShowAddrForm((v) => !v)}
                className="border border-gold/40 px-3 py-1.5 text-xs uppercase text-gold hover:bg-gold hover:text-obsidian inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Address
              </button>
            </div>

            {showAddrForm && (
              <form onSubmit={handleAddAddress} className="p-4 bg-charcoal/70 border border-gold/25 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input placeholder="Recipient Name" value={addrForm.full_name} onChange={(e) => setAddrForm({ ...addrForm, full_name: e.target.value })} className="bg-obsidian border border-white/15 p-2.5" />
                <input placeholder="10-Digit Phone" required value={addrForm.phone} onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })} className="bg-obsidian border border-white/15 p-2.5" />
                <input placeholder="House / Flat / Building *" required value={addrForm.house_building} onChange={(e) => setAddrForm({ ...addrForm, house_building: e.target.value })} className="bg-obsidian border border-white/15 p-2.5" />
                <input placeholder="Street / Locality *" required value={addrForm.street} onChange={(e) => setAddrForm({ ...addrForm, street: e.target.value })} className="bg-obsidian border border-white/15 p-2.5" />
                <input placeholder="City *" required value={addrForm.city} onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })} className="bg-obsidian border border-white/15 p-2.5" />
                <input placeholder="State *" required value={addrForm.state} onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })} className="bg-obsidian border border-white/15 p-2.5" />
                <input placeholder="6-Digit Pincode *" required value={addrForm.pincode} onChange={(e) => setAddrForm({ ...addrForm, pincode: e.target.value })} className="bg-obsidian border border-white/15 p-2.5" />
                <input placeholder="Landmark (optional)" value={addrForm.landmark} onChange={(e) => setAddrForm({ ...addrForm, landmark: e.target.value })} className="bg-obsidian border border-white/15 p-2.5" />
                <button type="submit" className="sm:col-span-2 bg-gold text-obsidian py-2.5 uppercase font-semibold">
                  Save Address
                </button>
              </form>
            )}

            {(profile?.addresses || []).length === 0 ? (
              <p className="text-xs text-muted">No saved addresses yet. Add one for express checkout.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {(profile?.addresses || []).map((a: any) => (
                  <div key={a.id} className="p-4 bg-charcoal/50 border border-white/10 flex justify-between gap-3">
                    <div className="space-y-1">
                      <p className="font-semibold text-ivory">
                        {a.full_name} {a.is_default && <span className="text-[10px] text-gold border border-gold/30 px-1.5 py-0.5 ml-1">Default</span>}
                      </p>
                      <p className="text-ivory/80">
                        {a.house_building}, {a.street}
                      </p>
                      <p className="text-muted">
                        {a.city}, {a.state} – {a.pincode}
                      </p>
                      <p className="text-muted">{a.phone}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete address"
                      onClick={() => handleDeleteAddress(a.id)}
                      className="text-muted hover:text-red-400 h-fit"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Order History */}
        <div className="space-y-4">
          <h2 className="font-serif text-2xl flex items-center gap-2">
            <Package className="w-5 h-5 text-gold" />
            Order History
          </h2>
          {orders.length === 0 ? (
            <p className="text-sm text-muted">
              No orders yet.{" "}
              <Link href="/collections" className="text-gold underline">
                Discover our fragrances
              </Link>
              .
            </p>
          ) : (
            <div className="space-y-3">
              {orders.map((o) => (
                <Link
                  key={o.order_number}
                  href={`/orders/${o.order_number}`}
                  className="block p-5 bg-onyx border border-white/10 hover:border-gold/50 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-gold font-semibold">{o.order_number}</p>
                    <p className="text-xs text-muted">
                      {new Date(o.created_at).toLocaleDateString()} · {o.items_count} item(s) · {o.payment_method.toUpperCase()}
                      {o.awb_code ? ` · AWB: ${o.awb_code}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">₹{o.total_amount.toFixed(2)}</p>
                    <p className="text-xs text-gold">{o.order_status}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Wishlist */}
        {wishlist.length > 0 && (
          <div className="space-y-4">
            <h2 className="font-serif text-2xl flex items-center gap-2">
              <Heart className="w-5 h-5 text-gold" />
              Saved Wishlist
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {wishlist.map((w: any) => {
                const p = w.products;
                if (!p) return null;
                const img = p.product_images?.[0]?.image_url;
                const price = p.product_variants?.[0]?.price ?? 799;
                return (
                  <Link
                    key={w.id}
                    href={`/products/${p.slug}`}
                    className="p-4 bg-onyx border border-white/10 hover:border-gold/40 flex gap-4 items-center"
                  >
                    <div className="relative w-16 h-20 bg-charcoal shrink-0">
                      {img && <Image src={img} alt={p.name} fill className="object-cover" />}
                    </div>
                    <div>
                      <p className="font-serif text-lg text-ivory">{p.name}</p>
                      <p className="text-xs text-muted">{p.category}</p>
                      <p className="text-sm text-gold mt-1">₹{Number(price).toFixed(0)}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
