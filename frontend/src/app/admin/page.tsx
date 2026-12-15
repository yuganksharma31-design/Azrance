"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

type Tab =
  | "overview"
  | "products"
  | "inventory"
  | "orders"
  | "payments"
  | "shipping"
  | "cod"
  | "returns"
  | "reviews"
  | "coupons"
  | "customers"
  | "migration"
  | "audit";

export default function AdminDashboardPage() {
  const [token, setToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<any>(null);
  const [email, setEmail] = useState("admin@azrance.com");
  const [password, setPassword] = useState("");
  const [loginErr, setLoginErr] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>("overview");
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Data slices
  const [dashboard, setDashboard] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [codList, setCodList] = useState<any[]>([]);
  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [subscribers, setSubscribers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Edit product modal state
  const [editingProd, setEditingProd] = useState<any | null>(null);

  // New Product form
  const [newProd, setNewProd] = useState({
    slug: "",
    name: "",
    category: "Unisex",
    collection_name: "Beyond The Boundaries",
    scent_family: "Amber & Oud",
    short_description: "",
    fragrance_story: "",
    sku: "",
    price: 799,
    compare_at_price: 1299,
    initial_stock: 50,
    image_url: "/images/azrance/products/desert-gem-1.jpg",
  });

  // New Coupon form
  const [newCoupon, setNewCoupon] = useState({
    code: "",
    discount_type: "percentage",
    discount_value: 15,
    min_order_amount: 999,
  });

  useEffect(() => {
    const saved = window.localStorage.getItem("azrance_admin_token");
    if (saved) {
      setToken(saved);
      verifyAndLoad(saved);
    }
  }, []);

  async function verifyAndLoad(t: string) {
    try {
      const me = await apiFetch<any>("/admin/auth/me", {}, t);
      setAdminUser(me);
      await loadTabData("overview", t);
    } catch {
      window.localStorage.removeItem("azrance_admin_token");
      setToken(null);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr(null);
    try {
      const res = await apiFetch<{ access_token: string; admin: any }>("/admin/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      window.localStorage.setItem("azrance_admin_token", res.access_token);
      setToken(res.access_token);
      setAdminUser(res.admin);
      await loadTabData("overview", res.access_token);
    } catch (err) {
      setLoginErr(err instanceof Error ? err.message : "Login failed");
    }
  }

  async function loadTabData(target: Tab, tok = token) {
    if (!tok) return;
    setTab(target);
    try {
      if (target === "overview") {
        setDashboard(await apiFetch("/admin/dashboard", {}, tok));
      } else if (target === "products") {
        setProducts((await apiFetch<any>("/admin/products", {}, tok)).products || []);
      } else if (target === "inventory") {
        setInventory((await apiFetch<any>("/admin/inventory", {}, tok)).inventory || []);
      } else if (target === "orders") {
        setOrders((await apiFetch<any>("/admin/orders", {}, tok)).orders || []);
      } else if (target === "payments") {
        const res = await apiFetch<any>("/admin/payments", {}, tok);
        setPayments(res.payments || []);
        setWebhookEvents(res.webhook_events || []);
      } else if (target === "shipping") {
        setShipments((await apiFetch<any>("/admin/shipments", {}, tok)).shipments || []);
      } else if (target === "cod") {
        setCodList((await apiFetch<any>("/admin/cod", {}, tok)).cod_records || []);
      } else if (target === "returns") {
        setReturnsList((await apiFetch<any>("/admin/returns", {}, tok)).returns || []);
      } else if (target === "reviews") {
        setReviews((await apiFetch<any>("/admin/reviews", {}, tok)).reviews || []);
      } else if (target === "coupons") {
        setCoupons((await apiFetch<any>("/admin/coupons", {}, tok)).coupons || []);
      } else if (target === "customers") {
        const [c, n] = await Promise.all([
          apiFetch<any>("/admin/customers", {}, tok),
          apiFetch<any>("/admin/newsletter", {}, tok),
        ]);
        setCustomers(c.customers || []);
        setSubscribers(n.subscribers || []);
      } else if (target === "audit") {
        setAuditLogs((await apiFetch<any>("/admin/audit-logs", {}, tok)).logs || []);
      }
    } catch (err) {
      setStatusToast(err instanceof Error ? err.message : "Failed to load admin data");
    }
  }

  async function handleCsvImport(kind: "products" | "customers" | "orders", file: File) {
    if (!token) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await apiFetch<any>(`/admin/import/shopify/${kind}`, { method: "POST", body: fd }, token);
      setStatusToast(`Shopify ${kind} import complete: ${JSON.stringify(res)}`);
    } catch (err) {
      setStatusToast(err instanceof Error ? err.message : "CSV import failed");
    }
  }

  if (!token) {
    return (
      <div className="pt-36 pb-24 bg-obsidian min-h-screen text-ivory flex items-center justify-center px-5">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md p-8 bg-onyx border border-gold/30 space-y-5"
        >
          <div className="text-center space-y-1">
            <p className="text-xs tracking-[0.3em] uppercase text-gold">AZRANCE Atelier</p>
            <h1 className="font-serif text-4xl">Admin Command Center</h1>
          </div>
          {loginErr && <p className="text-xs text-red-300">{loginErr}</p>}
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Admin Email"
            className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
          />
          <button
            type="submit"
            className="w-full bg-gold text-obsidian py-3.5 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light"
          >
            Authenticate
          </button>
        </form>
      </div>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "orders", label: "Orders" },
    { id: "products", label: "Products" },
    { id: "inventory", label: "Inventory" },
    { id: "payments", label: "Payments" },
    { id: "shipping", label: "Shiprocket" },
    { id: "cod", label: "COD Ledger" },
    { id: "returns", label: "Returns" },
    { id: "reviews", label: "Reviews" },
    { id: "coupons", label: "Coupons" },
    { id: "customers", label: "Customers" },
    { id: "migration", label: "Shopify Import" },
    { id: "audit", label: "Audit Logs" },
  ];

  return (
    <div className="pt-28 pb-20 bg-obsidian min-h-screen text-ivory">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gold/25 pb-5">
          <div>
            <p className="text-xs tracking-[0.3em] uppercase text-gold">
              AZRANCE Operations · {adminUser?.role}
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl">Administration Dashboard</h1>
          </div>
          <button
            type="button"
            onClick={() => {
              window.localStorage.removeItem("azrance_admin_token");
              setToken(null);
            }}
            className="border border-gold/40 px-4 py-2 text-xs uppercase tracking-luxury hover:border-gold"
          >
            Sign Out ({adminUser?.email})
          </button>
        </div>

        {/* Navigation Pills */}
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => loadTabData(t.id)}
              className={`px-3.5 py-2 text-[11px] tracking-luxury uppercase border transition-colors ${
                tab === t.id
                  ? "bg-gold text-obsidian border-gold font-semibold"
                  : "border-white/15 text-ivory/75 hover:border-gold/50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {statusToast && (
          <div className="p-4 bg-charcoal border border-gold/40 text-xs text-gold flex justify-between">
            <span>{statusToast}</span>
            <button type="button" onClick={() => setStatusToast(null)}>
              Dismiss
            </button>
          </div>
        )}

        {/* OVERVIEW */}
        {tab === "overview" && dashboard && (
          <div className="space-y-8">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                { label: "Total Revenue", val: `₹${dashboard.metrics.total_revenue.toFixed(0)}` },
                { label: "Total Orders", val: dashboard.metrics.total_orders },
                { label: "Pending Orders", val: dashboard.metrics.pending_orders },
                { label: "Delivered", val: dashboard.metrics.delivered_orders },
                { label: "Avg Order Value", val: `₹${dashboard.metrics.average_order_value.toFixed(0)}` },
              ].map((kpi) => (
                <div key={kpi.label} className="p-5 bg-onyx border border-gold/20">
                  <p className="text-[10px] tracking-luxury uppercase text-muted">{kpi.label}</p>
                  <p className="font-serif text-3xl text-gold mt-2">{kpi.val}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-6 bg-onyx border border-white/10 space-y-3">
                <h2 className="font-serif text-2xl text-gold">Payment &amp; Shipping Summary</h2>
                <p className="text-xs text-ivory/80">
                  Captured Prepaid: {dashboard.payment_summary.captured_count} orders (₹
                  {dashboard.payment_summary.captured_amount}) · Failed:{" "}
                  {dashboard.payment_summary.failed_count}
                </p>
                <p className="text-xs text-ivory/80">
                  COD Pending: {dashboard.payment_summary.cod_pending_count} orders (₹
                  {dashboard.payment_summary.cod_pending_amount})
                </p>
                <p className="text-xs text-ivory/80">
                  Shipments: {dashboard.shipping_summary.total_shipments} total · In Transit:{" "}
                  {dashboard.shipping_summary.in_transit} · Delivered:{" "}
                  {dashboard.shipping_summary.delivered} · RTO: {dashboard.shipping_summary.rto}
                </p>
              </div>

              <div className="p-6 bg-onyx border border-white/10 space-y-3">
                <h2 className="font-serif text-2xl text-gold">Inventory Alerts</h2>
                {dashboard.inventory_alerts.length === 0 ? (
                  <p className="text-xs text-muted">All fragrance SKUs are above low-stock thresholds.</p>
                ) : (
                  dashboard.inventory_alerts.map((al: any) => (
                    <p key={al.variant_id} className="text-xs text-amber-300">
                      {al.product_name} ({al.sku}): {al.available} left (threshold {al.threshold})
                    </p>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ORDERS */}
        {tab === "orders" && (
          <div className="space-y-4">
            {orders.map((o) => (
              <div
                key={o.id}
                className="p-5 bg-onyx border border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-gold">
                      {o.order_number} · ₹{o.total_amount.toFixed(2)} ({o.payment_method.toUpperCase()})
                    </p>
                    <span className="text-[10px] text-muted">
                      {new Date(o.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p>
                    {o.customer_name} ({o.customer_email} · {o.customer_phone}) · {o.shipping_city} – {o.shipping_pincode}
                  </p>
                  <p className="text-ivory/80">
                    Items ({o.total_quantity ?? o.items?.length ?? 0}):{" "}
                    {(o.items || []).map((it: any) => `${it.name} × ${it.qty}`).join(", ")}
                  </p>
                  <p className="text-muted">
                    Order: <span className="text-ivory">{o.order_status}</span> | Payment:{" "}
                    <span className="text-ivory">{o.payment_status}</span> | Shipping:{" "}
                    <span className="text-ivory">{o.shipping_status}</span>
                    {o.courier_name ? ` | Courier: ${o.courier_name}` : ""}
                    {o.awb_code ? ` | AWB: ${o.awb_code}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch<any>(
                        `/admin/orders/${o.id}/shiprocket/fulfill`,
                        { method: "POST", body: JSON.stringify({}) },
                        token
                      );
                      setStatusToast(
                        res.idempotent_replay
                          ? `Existing shipment reused: AWB ${res.awb_code}`
                          : `Shipment created: AWB ${res.awb_code}`
                      );
                      loadTabData("orders");
                    }}
                    className="bg-gold text-obsidian px-3 py-2 uppercase font-semibold"
                  >
                    {o.awb_code ? "View / Sync AWB" : "Create Shiprocket AWB"}
                  </button>
                  <select
                    value={o.order_status}
                    onChange={async (e) => {
                      await apiFetch(
                        `/admin/orders/${o.id}/status`,
                        {
                          method: "PATCH",
                          body: JSON.stringify({ order_status: e.target.value }),
                        },
                        token
                      );
                      setStatusToast(`Updated ${o.order_number} -> ${e.target.value}`);
                      loadTabData("orders");
                    }}
                    className="bg-charcoal border border-white/20 px-2 py-2"
                  >
                    {[
                      "Pending Payment",
                      "Confirmed",
                      "Processing",
                      "Ready to Ship",
                      "Pickup Scheduled",
                      "Shipped",
                      "In Transit",
                      "Out for Delivery",
                      "Delivered",
                      "Cancelled",
                    ].map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch<any>(
                        `/admin/orders/${o.id}/refund`,
                        {
                          method: "POST",
                          body: JSON.stringify({ amount: o.total_amount, reason: "Admin refund", restock_items: true }),
                        },
                        token
                      );
                      setStatusToast(`Refund processed: ${res.refund_id}`);
                      loadTabData("orders");
                    }}
                    className="border border-red-400/50 text-red-300 px-3 py-2 uppercase"
                  >
                    Refund
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* PRODUCTS */}
        {tab === "products" && (
          <div className="space-y-8">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch("/admin/products", { method: "POST", body: JSON.stringify(newProd) }, token);
                setStatusToast(`Created product ${newProd.name}`);
                loadTabData("products");
              }}
              className="p-6 bg-onyx border border-gold/25 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
            >
              <h3 className="sm:col-span-3 font-serif text-2xl text-gold">Add New Fragrance</h3>
              <input placeholder="Slug (e.g. oud-velvet)" required value={newProd.slug} onChange={(e) => setNewProd({ ...newProd, slug: e.target.value })} className="bg-charcoal border border-white/15 p-2.5" />
              <input placeholder="Name" required value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} className="bg-charcoal border border-white/15 p-2.5" />
              <input placeholder="SKU" required value={newProd.sku} onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })} className="bg-charcoal border border-white/15 p-2.5" />
              <input placeholder="Category (For Him / For Her / Unisex)" value={newProd.category} onChange={(e) => setNewProd({ ...newProd, category: e.target.value })} className="bg-charcoal border border-white/15 p-2.5" />
              <input placeholder="Price (INR)" type="number" value={newProd.price} onChange={(e) => setNewProd({ ...newProd, price: Number(e.target.value) })} className="bg-charcoal border border-white/15 p-2.5" />
              <input placeholder="Initial Stock" type="number" value={newProd.initial_stock} onChange={(e) => setNewProd({ ...newProd, initial_stock: Number(e.target.value) })} className="bg-charcoal border border-white/15 p-2.5" />
              <input placeholder="Short Description" required value={newProd.short_description} onChange={(e) => setNewProd({ ...newProd, short_description: e.target.value })} className="sm:col-span-3 bg-charcoal border border-white/15 p-2.5" />
              <textarea placeholder="Fragrance Story" required value={newProd.fragrance_story} onChange={(e) => setNewProd({ ...newProd, fragrance_story: e.target.value })} className="sm:col-span-3 bg-charcoal border border-white/15 p-2.5" />
              <button type="submit" className="bg-gold text-obsidian py-2.5 uppercase font-semibold">
                Create Fragrance
              </button>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {products.map((p) => (
                <div key={p.id} className="p-4 bg-onyx border border-white/10 flex justify-between items-center gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-serif text-xl text-ivory truncate">{p.name}</p>
                    <p className="text-muted">
                      {p.category} · {p.collection_name} · ₹{p.variants[0]?.price} · Stock:{" "}
                      {p.variants[0]?.available_stock}
                    </p>
                    <p className="text-[11px] text-gold/75 mt-1 truncate">
                      Top: {(p.top_notes || []).map((n: any) => n.name).join(", ")}
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingProd({
                          id: p.id,
                          name: p.name,
                          category: p.category,
                          collection_name: p.collection_name,
                          price: p.variants[0]?.price ?? 799,
                          compare_at_price: p.variants[0]?.compare_at_price ?? 1299,
                          quantity_on_hand: p.variants[0]?.available_stock ?? 50,
                          image_url: p.images[0]?.image_url || "",
                          short_description: p.short_description || "",
                          top_notes: (p.top_notes || []).map((n: any) => n.name).join(", "),
                          heart_notes: (p.heart_notes || []).map((n: any) => n.name).join(", "),
                          base_notes: (p.base_notes || []).map((n: any) => n.name).join(", "),
                        })
                      }
                      className="text-gold border border-gold/40 px-3 py-1.5 uppercase hover:bg-gold hover:text-obsidian"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/admin/products/${p.id}`, { method: "DELETE" }, token);
                        loadTabData("products");
                      }}
                      className="text-red-300 border border-red-400/30 px-3 py-1.5 uppercase"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {editingProd && (
              <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiFetch(
                      `/admin/products/${editingProd.id}`,
                      {
                        method: "PATCH",
                        body: JSON.stringify({
                          name: editingProd.name,
                          category: editingProd.category,
                          collection_name: editingProd.collection_name,
                          price: Number(editingProd.price),
                          compare_at_price: Number(editingProd.compare_at_price),
                          quantity_on_hand: Number(editingProd.quantity_on_hand),
                          image_url: editingProd.image_url,
                          short_description: editingProd.short_description,
                          notes: {
                            top: editingProd.top_notes,
                            heart: editingProd.heart_notes,
                            base: editingProd.base_notes,
                          },
                        }),
                      },
                      token
                    );
                    setStatusToast(`Updated product ${editingProd.name}`);
                    setEditingProd(null);
                    loadTabData("products");
                  }}
                  className="w-full max-w-2xl bg-onyx border border-gold/40 p-6 space-y-4 text-xs my-auto"
                >
                  <div className="flex justify-between items-center border-b border-white/10 pb-3">
                    <h3 className="font-serif text-2xl text-gold">Edit Fragrance — {editingProd.name}</h3>
                    <button type="button" onClick={() => setEditingProd(null)} className="text-muted hover:text-ivory">
                      Close
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-muted uppercase">Name</span>
                      <input value={editingProd.name} onChange={(e) => setEditingProd({ ...editingProd, name: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5" />
                    </label>
                    <label className="space-y-1">
                      <span className="text-muted uppercase">Category</span>
                      <select value={editingProd.category} onChange={(e) => setEditingProd({ ...editingProd, category: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5">
                        <option value="For Him">For Him</option>
                        <option value="For Her">For Her</option>
                        <option value="Unisex">Unisex</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-muted uppercase">Collection</span>
                      <select value={editingProd.collection_name} onChange={(e) => setEditingProd({ ...editingProd, collection_name: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5">
                        <option value="Men's Perfumes">Men&apos;s Perfumes</option>
                        <option value="Women's Perfumes">Women&apos;s Perfumes</option>
                        <option value="Beyond The Boundaries">Beyond The Boundaries</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-muted uppercase">Stock On Hand</span>
                      <input type="number" min={0} value={editingProd.quantity_on_hand} onChange={(e) => setEditingProd({ ...editingProd, quantity_on_hand: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5" />
                    </label>
                    <label className="space-y-1">
                      <span className="text-muted uppercase">Price (INR)</span>
                      <input type="number" min={0} value={editingProd.price} onChange={(e) => setEditingProd({ ...editingProd, price: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5" />
                    </label>
                    <label className="space-y-1">
                      <span className="text-muted uppercase">Compare At Price</span>
                      <input type="number" min={0} value={editingProd.compare_at_price} onChange={(e) => setEditingProd({ ...editingProd, compare_at_price: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5" />
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-muted uppercase">Primary Image URL</span>
                      <input value={editingProd.image_url} onChange={(e) => setEditingProd({ ...editingProd, image_url: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5" />
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-muted uppercase">Top Notes (comma-separated)</span>
                      <input value={editingProd.top_notes} onChange={(e) => setEditingProd({ ...editingProd, top_notes: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5" />
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-muted uppercase">Heart Notes (comma-separated)</span>
                      <input value={editingProd.heart_notes} onChange={(e) => setEditingProd({ ...editingProd, heart_notes: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5" />
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-muted uppercase">Base Notes (comma-separated)</span>
                      <input value={editingProd.base_notes} onChange={(e) => setEditingProd({ ...editingProd, base_notes: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5" />
                    </label>
                  </div>
                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={() => setEditingProd(null)} className="border border-white/20 px-4 py-2 uppercase">
                      Cancel
                    </button>
                    <button type="submit" className="bg-gold text-obsidian px-6 py-2 uppercase font-semibold">
                      Save Changes
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* INVENTORY */}
        {tab === "inventory" && (
          <div className="space-y-3">
            {inventory.map((inv) => (
              <div key={inv.variant_id} className="p-4 bg-onyx border border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div>
                  <p className="text-sm font-medium text-ivory">
                    {inv.product_name} ({inv.size_label}) · SKU: {inv.sku}
                  </p>
                  <p className="text-muted">
                    On Hand: {inv.quantity_on_hand} | Reserved: {inv.quantity_reserved} | Available:{" "}
                    <span className={inv.is_low_stock ? "text-amber-300 font-semibold" : "text-gold"}>
                      {inv.available}
                    </span>
                  </p>
                </div>
                <div className="flex gap-2">
                  {[10, -1].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={async () => {
                        await apiFetch(
                          `/admin/inventory/${inv.variant_id}/adjust`,
                          {
                            method: "POST",
                            body: JSON.stringify({ delta, note: `Quick admin adjust ${delta}` }),
                          },
                          token
                        );
                        loadTabData("inventory");
                      }}
                      className="border border-gold/40 px-3 py-1.5 text-gold hover:bg-gold hover:text-obsidian"
                    >
                      {delta > 0 ? `+${delta}` : delta}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* PAYMENTS */}
        {tab === "payments" && (
          <div className="space-y-6">
            <div className="space-y-3">
              {payments.map((p) => (
                <div key={p.id} className="p-4 bg-onyx border border-white/10 text-xs flex flex-wrap justify-between items-center gap-4">
                  <div className="space-y-1">
                    <p className="text-gold font-medium">
                      {p.order_number} · {p.provider.toUpperCase()} ({p.mode})
                    </p>
                    <p className="text-muted">
                      Order ID: {p.razorpay_order_id || "—"} | Payment ID: {p.razorpay_payment_id || "—"} | Method: {p.method || "—"}
                    </p>
                    <p className="text-muted">
                      Verification: {p.verified_at ? `Verified (${new Date(p.verified_at).toLocaleString()})` : "Pending"} · Refund: {p.refund_status || "none"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {p.status === "authorized" && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/admin/payments/${p.id}/capture`, { method: "POST" }, token);
                          setStatusToast(`Captured payment for ${p.order_number}`);
                          loadTabData("payments");
                        }}
                        className="bg-gold text-obsidian px-3 py-1.5 uppercase font-semibold"
                      >
                        Capture Payment
                      </button>
                    )}
                    <div className="text-right">
                      <p className="text-sm">₹{p.amount.toFixed(2)}</p>
                      <p className="uppercase text-gold">{p.status}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {webhookEvents.length > 0 && (
              <div className="p-5 bg-onyx border border-gold/20 space-y-3">
                <h3 className="font-serif text-xl text-gold">Payment Webhook Event History</h3>
                <div className="space-y-2 text-xs">
                  {webhookEvents.map((ev) => (
                    <div key={ev.id} className="border-b border-white/10 pb-2 flex flex-wrap justify-between gap-2">
                      <span>
                        <strong className="text-ivory">{ev.event_type}</strong> · {ev.event_id} · {ev.processing_note}
                      </span>
                      <span className="text-muted">{new Date(ev.created_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SHIPROCKET */}
        {tab === "shipping" && (
          <div className="space-y-3">
            {shipments.map((s) => (
              <div key={s.id} className="p-4 bg-onyx border border-white/10 text-xs space-y-3">
                <div className="flex flex-wrap justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-gold font-medium">
                      {s.order_number} ({s.shipment_type}) · {s.courier_name}
                    </p>
                    <p className="text-muted">
                      AWB: {s.awb_code || "Pending"} · SR Order: {s.shiprocket_order_id} · Shipment ID: {s.shiprocket_shipment_id}
                    </p>
                    <p className="text-muted">
                      Pickup: {s.pickup_status || "—"} {s.pickup_scheduled_date ? `(${s.pickup_scheduled_date})` : ""} · Delivery Status: <span className="text-ivory">{s.status}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {s.label_url && (
                      <a href={s.label_url} target="_blank" rel="noreferrer" className="text-gold underline">
                        Label PDF
                      </a>
                    )}
                    {s.invoice_url && (
                      <a href={s.invoice_url} target="_blank" rel="noreferrer" className="text-gold underline">
                        Invoice PDF
                      </a>
                    )}
                    {s.tracking_url && (
                      <a href={s.tracking_url} target="_blank" rel="noreferrer" className="text-gold underline">
                        Track
                      </a>
                    )}
                  </div>
                </div>
                {s.tracking_events?.length > 0 && (
                  <div className="border-t border-white/10 pt-2 space-y-1 text-[11px] text-ivory/75">
                    {s.tracking_events.slice(0, 4).map((ev: any, idx: number) => (
                      <p key={idx}>
                        <span className="text-gold">{ev.status}</span> — {ev.activity} ({ev.location || "Transit"}) · {new Date(ev.event_time).toLocaleString()}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* COD LEDGER */}
        {tab === "cod" && (
          <div className="space-y-3">
            {codList.map((c) => (
              <div key={c.id} className="p-4 bg-onyx border border-white/10 text-xs flex justify-between items-center">
                <div>
                  <p className="text-gold font-medium">
                    {c.order_number} · {c.customer_name} · ₹{c.cod_amount.toFixed(2)}
                  </p>
                  <p className="text-muted">Collection: {c.collection_status} · Ref: {c.remittance_reference || "Pending"}</p>
                </div>
                {c.collection_status !== "remitted" && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(
                        `/admin/cod/${c.id}`,
                        {
                          method: "PATCH",
                          body: JSON.stringify({
                            collection_status: "remitted",
                            remitted_amount: c.cod_amount,
                            remittance_reference: `REM-${c.order_number}`,
                          }),
                        },
                        token
                      );
                      loadTabData("cod");
                    }}
                    className="bg-gold text-obsidian px-3 py-1.5 uppercase font-semibold"
                  >
                    Mark Remitted
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* RETURNS */}
        {tab === "returns" && (
          <div className="space-y-3">
            {returnsList.map((r) => (
              <div key={r.id} className="p-4 bg-onyx border border-white/10 text-xs flex flex-wrap justify-between items-center gap-4">
                <div>
                  <p className="text-gold font-medium">
                    {r.rma_number} · Order {r.order_number} (₹{r.order_total})
                  </p>
                  <p className="text-muted">Reason: {r.reason} · Status: {r.status}</p>
                </div>
                <div className="flex gap-2">
                  {r.status === "Requested" && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/admin/returns/${r.id}/approve`, { method: "POST" }, token);
                        loadTabData("returns");
                      }}
                      className="bg-gold text-obsidian px-3 py-1.5 uppercase font-semibold"
                    >
                      Approve &amp; Schedule Reverse Pickup
                    </button>
                  )}
                  {r.status !== "Refunded" && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(
                          `/admin/returns/${r.id}/inspect-refund`,
                          { method: "POST", body: JSON.stringify({ passed: true, restock_items: true }) },
                          token
                        );
                        loadTabData("returns");
                      }}
                      className="border border-gold text-gold px-3 py-1.5 uppercase"
                    >
                      Pass Inspection &amp; Refund
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* REVIEWS */}
        {tab === "reviews" && (
          <div className="space-y-3">
            {reviews.map((rev) => (
              <div key={rev.id} className="p-4 bg-onyx border border-white/10 text-xs flex justify-between items-center gap-4">
                <div>
                  <p className="text-gold font-medium">
                    {rev.product_name} · {rev.rating}★ · {rev.title}
                  </p>
                  <p className="text-ivory/80">{rev.body}</p>
                  <p className="text-muted">
                    By {rev.author_name} ({rev.author_email}) · Verified: {String(rev.is_verified_purchase)} · Status: {rev.moderation_status}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/admin/reviews/${rev.id}`, { method: "PATCH", body: JSON.stringify({ moderation_status: "approved" }) }, token);
                      loadTabData("reviews");
                    }}
                    className="bg-gold text-obsidian px-3 py-1.5 uppercase font-semibold"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/admin/reviews/${rev.id}`, { method: "PATCH", body: JSON.stringify({ moderation_status: "rejected" }) }, token);
                      loadTabData("reviews");
                    }}
                    className="border border-red-400/40 text-red-300 px-3 py-1.5 uppercase"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* COUPONS */}
        {tab === "coupons" && (
          <div className="space-y-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch("/admin/coupons", { method: "POST", body: JSON.stringify(newCoupon) }, token);
                loadTabData("coupons");
              }}
              className="p-5 bg-onyx border border-gold/25 flex flex-wrap gap-3 text-xs"
            >
              <input placeholder="Code" required value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value })} className="bg-charcoal border border-white/15 p-2.5" />
              <select value={newCoupon.discount_type} onChange={(e) => setNewCoupon({ ...newCoupon, discount_type: e.target.value })} className="bg-charcoal border border-white/15 p-2.5">
                <option value="percentage">Percentage</option>
                <option value="fixed">Fixed INR</option>
              </select>
              <input type="number" placeholder="Value" value={newCoupon.discount_value} onChange={(e) => setNewCoupon({ ...newCoupon, discount_value: Number(e.target.value) })} className="bg-charcoal border border-white/15 p-2.5" />
              <input type="number" placeholder="Min Order" value={newCoupon.min_order_amount} onChange={(e) => setNewCoupon({ ...newCoupon, min_order_amount: Number(e.target.value) })} className="bg-charcoal border border-white/15 p-2.5" />
              <button type="submit" className="bg-gold text-obsidian px-5 py-2.5 uppercase font-semibold">
                Create Coupon
              </button>
            </form>
            {coupons.map((c) => (
              <div key={c.id} className="p-4 bg-onyx border border-white/10 text-xs flex justify-between">
                <span className="text-gold font-semibold">{c.code}</span>
                <span>
                  {c.discount_type === "percentage" ? `${c.discount_value}%` : `₹${c.discount_value}`} · Min ₹{c.min_order_amount} · Used {c.times_used}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* CUSTOMERS & NEWSLETTER */}
        {tab === "customers" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="p-5 bg-onyx border border-white/10 space-y-2">
              <h3 className="font-serif text-2xl text-gold">Customers ({customers.length})</h3>
              {customers.map((c) => (
                <div key={c.id} className="border-b border-white/10 py-2">
                  {c.full_name} · {c.email} · {c.phone || "No phone"}
                </div>
              ))}
            </div>
            <div className="p-5 bg-onyx border border-white/10 space-y-2">
              <h3 className="font-serif text-2xl text-gold">Newsletter ({subscribers.length})</h3>
              {subscribers.map((s) => (
                <div key={s.id} className="border-b border-white/10 py-2">
                  {s.email} ({s.source})
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SHOPIFY CSV MIGRATION */}
        {tab === "migration" && (
          <div className="p-6 bg-onyx border border-gold/25 space-y-6 text-xs">
            <h2 className="font-serif text-3xl text-gold">Shopify Independent Migration Tools</h2>
            <p className="text-muted">
              Import historical Shopify CSV exports directly into PostgreSQL with zero ongoing
              Shopify API dependency.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {(["products", "customers", "orders"] as const).map((kind) => (
                <label
                  key={kind}
                  className="p-5 border border-dashed border-gold/40 bg-charcoal/50 cursor-pointer block space-y-2 hover:border-gold"
                >
                  <span className="block text-sm font-serif text-ivory capitalize">
                    Upload Shopify {kind} CSV
                  </span>
                  <input
                    type="file"
                    accept=".csv"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleCsvImport(kind, f);
                    }}
                    className="block w-full text-xs text-muted"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* AUDIT LOGS */}
        {tab === "audit" && (
          <div className="space-y-2 text-xs">
            {auditLogs.map((l) => (
              <div key={l.id} className="p-3 bg-onyx border border-white/10 flex justify-between gap-4">
                <span>
                  <strong className="text-gold">{l.action}</strong> · {l.entity_type} ({l.entity_id || "—"}) · by {l.actor_email || l.actor_type}
                </span>
                <span className="text-muted">{new Date(l.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
