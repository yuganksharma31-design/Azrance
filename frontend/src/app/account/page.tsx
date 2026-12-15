"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

export default function AccountPage() {
  const [token, setToken] = useState<string | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [profile, setProfile] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("azrance_customer_token");
    if (saved) {
      setToken(saved);
      loadAccount(saved);
    }
  }, []);

  async function loadAccount(t: string) {
    try {
      const [p, o] = await Promise.all([
        apiFetch<any>("/auth/me", {}, t),
        apiFetch<{ orders: any[] }>("/auth/orders", {}, t),
      ]);
      setProfile(p);
      setOrders(o.orders || []);
    } catch {
      window.localStorage.removeItem("azrance_customer_token");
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
      <div className="max-w-5xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="flex items-center justify-between border-b border-gold/20 pb-6">
          <div>
            <p className="text-xs tracking-[0.3em] uppercase text-gold">Member Profile</p>
            <h1 className="font-serif text-4xl mt-1">{profile?.full_name || "Welcome"}</h1>
            <p className="text-xs text-muted mt-1">{profile?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              window.localStorage.removeItem("azrance_customer_token");
              setToken(null);
              setProfile(null);
            }}
            className="border border-gold/40 px-5 py-2 text-xs uppercase tracking-luxury hover:border-gold"
          >
            Sign Out
          </button>
        </div>

        <div className="space-y-4">
          <h2 className="font-serif text-2xl">Order History</h2>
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
                      {new Date(o.created_at).toLocaleDateString()} · {o.items_count} item(s)
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">₹{o.total_amount.toFixed(2)}</p>
                    <p className="text-xs text-muted">{o.order_status}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
