"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { OrderDetailModal, SalesBarChart } from "@/components/admin/AdminWidgets";

type Tab =
  | "overview"
  | "orders"
  | "products"
  | "collections"
  | "inventory"
  | "payments"
  | "shipping"
  | "cod"
  | "returns"
  | "reviews"
  | "coupons"
  | "customers"
  | "settings"
  | "migration"
  | "audit";

export default function AdminDashboardPage() {
  const [token, setToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<any>(null);
  const [email, setEmail] = useState("admin@azrance.com");
  const [password, setPassword] = useState("");
  const [loginErr, setLoginErr] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Data slices
  const [dashboard, setDashboard] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [collections, setCollections] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<any | null>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [refunds, setRefunds] = useState<any[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [codList, setCodList] = useState<any[]>([]);
  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [subscribers, setSubscribers] = useState<any[]>([]);
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [integrations, setIntegrations] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Filters
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");

  // Inventory manual adjust
  const [adjustingInv, setAdjustingInv] = useState<{
    variant_id: number;
    sku: string;
    product_name: string;
    delta: number;
    note: string;
    threshold: number;
  } | null>(null);

  // Edit product modal state
  const [editingProd, setEditingProd] = useState<any | null>(null);
  const [uploadingImg, setUploadingImg] = useState(false);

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
    meta_title: "",
    meta_description: "",
  });

  // New Collection form
  const [newCol, setNewCol] = useState({ name: "", description: "" });

  // New Coupon form
  const [newCoupon, setNewCoupon] = useState({
    code: "",
    discount_type: "percentage",
    discount_value: 15,
    min_order_amount: 999,
    usage_limit: "",
  });

  // Shipping policy settings
  const [policyForm, setPolicyForm] = useState({
    free_shipping_threshold: 999,
    flat_shipping_fee: 79,
    cod_fee: 49,
    cod_max_order_amount: 10000,
    cod_enabled: true,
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
    setLoading(true);
    try {
      if (target === "overview") {
        setDashboard(await apiFetch("/admin/dashboard", {}, tok));
      } else if (target === "products") {
        setProducts((await apiFetch<any>("/admin/products", {}, tok)).products || []);
      } else if (target === "collections") {
        setCollections((await apiFetch<any>("/admin/collections", {}, tok)).collections || []);
      } else if (target === "inventory") {
        const res = await apiFetch<any>("/admin/inventory", {}, tok);
        setInventory(res.inventory || []);
        setMovements(res.movements || []);
        setWarehouses(res.warehouses || []);
      } else if (target === "orders") {
        const qs = new URLSearchParams();
        if (orderSearch.trim()) qs.set("q", orderSearch.trim());
        if (orderStatusFilter) qs.set("status_filter", orderStatusFilter);
        setOrders((await apiFetch<any>(`/admin/orders?${qs.toString()}`, {}, tok)).orders || []);
      } else if (target === "payments") {
        const res = await apiFetch<any>("/admin/payments", {}, tok);
        setPayments(res.payments || []);
        setWebhookEvents(res.webhook_events || []);
        setRefunds(res.refunds || []);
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
        const qs = customerSearch.trim() ? `?q=${encodeURIComponent(customerSearch.trim())}` : "";
        const [c, n, inq] = await Promise.all([
          apiFetch<any>(`/admin/customers${qs}`, {}, tok),
          apiFetch<any>("/admin/newsletter", {}, tok),
          apiFetch<any>("/admin/inquiries", {}, tok),
        ]);
        setCustomers(c.customers || []);
        setSubscribers(n.subscribers || []);
        setInquiries(inq.inquiries || []);
      } else if (target === "settings") {
        const [st, nt] = await Promise.all([
          apiFetch<any>("/admin/settings", {}, tok),
          apiFetch<any>("/admin/notifications", {}, tok),
        ]);
        if (st.settings?.shipping_policy) {
          setPolicyForm((prev) => ({ ...prev, ...st.settings.shipping_policy }));
        }
        setIntegrations(st.integrations || null);
        setNotifications(nt.notifications || []);
      } else if (target === "audit") {
        setAuditLogs((await apiFetch<any>("/admin/audit-logs", {}, tok)).logs || []);
      }
    } catch (err) {
      setStatusToast(err instanceof Error ? err.message : "Failed to load admin data");
    } finally {
      setLoading(false);
    }
  }

  async function handleImageUpload(file: File, onUrl: (url: string) => void) {
    if (!token) return;
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<{ image_url: string }>(
        "/admin/upload-image",
        { method: "POST", body: fd },
        token
      );
      onUrl(res.image_url);
      setStatusToast("Image uploaded to Supabase Storage.");
    } catch (err) {
      setStatusToast(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setUploadingImg(false);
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

  function exportInventoryCsv() {
    const header = ["Variant ID", "SKU", "Product", "Size", "On Hand", "Reserved", "Committed", "Available", "Threshold", "Status"];
    const lines = inventory.map((inv) => [
      inv.variant_id,
      inv.sku,
      `"${String(inv.product_name).replace(/"/g, '""')}"`,
      inv.size_label,
      inv.quantity_on_hand,
      inv.quantity_reserved,
      inv.quantity_committed ?? 0,
      inv.available,
      inv.low_stock_threshold,
      inv.is_out_of_stock ? "OUT_OF_STOCK" : inv.is_low_stock ? "LOW_STOCK" : "IN_STOCK",
    ]);
    const csv = [header.join(","), ...lines.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `azrance-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
    { id: "collections", label: "Collections" },
    { id: "inventory", label: "Inventory" },
    { id: "payments", label: "Payments & Refunds" },
    { id: "shipping", label: "Shiprocket" },
    { id: "cod", label: "COD Ledger" },
    { id: "returns", label: "Returns" },
    { id: "reviews", label: "Reviews" },
    { id: "coupons", label: "Coupons" },
    { id: "customers", label: "Customers" },
    { id: "settings", label: "Settings" },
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
            onClick={async () => {
              window.localStorage.removeItem("azrance_admin_token");
              try {
                await createClient().auth.signOut();
              } catch {
                // ignore
              }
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

        {loading && <p className="text-xs text-gold">Loading live Supabase data...</p>}

        {/* OVERVIEW */}
        {tab === "overview" && dashboard && (
          <div className="space-y-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: "Total Revenue", val: `₹${dashboard.metrics.total_revenue.toFixed(0)}` },
                { label: "Total Orders", val: dashboard.metrics.total_orders },
                { label: "Pending Orders", val: dashboard.metrics.pending_orders },
                { label: "Delivered", val: dashboard.metrics.delivered_orders },
                { label: "Avg Order Value", val: `₹${dashboard.metrics.average_order_value.toFixed(0)}` },
                { label: "Customers", val: dashboard.metrics.total_customers ?? 0 },
                { label: "Repeat Rate", val: `${dashboard.metrics.repeat_customer_rate ?? 0}%` },
                { label: "Abandoned Carts", val: dashboard.metrics.abandoned_carts_count ?? 0 },
              ].map((kpi) => (
                <div key={kpi.label} className="p-5 bg-onyx border border-gold/20">
                  <p className="text-[10px] tracking-luxury uppercase text-muted">{kpi.label}</p>
                  <p className="font-serif text-3xl text-gold mt-2">{kpi.val}</p>
                </div>
              ))}
            </div>

            {dashboard.sales_chart && <SalesBarChart data={dashboard.sales_chart} />}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-6 bg-onyx border border-white/10 space-y-3">
                <h2 className="font-serif text-2xl text-gold">COD vs Prepaid &amp; Fulfillment</h2>
                <p className="text-xs text-ivory/80">
                  Prepaid Orders: {dashboard.channel_breakdown?.prepaid_orders ?? 0} (₹
                  {dashboard.channel_breakdown?.prepaid_revenue ?? 0}) · COD Orders:{" "}
                  {dashboard.channel_breakdown?.cod_orders ?? 0} (₹
                  {dashboard.channel_breakdown?.cod_revenue ?? 0})
                </p>
                <p className="text-xs text-ivory/80">
                  Captured Prepaid: {dashboard.payment_summary.captured_count} orders (₹
                  {dashboard.payment_summary.captured_amount}) · Failed:{" "}
                  {dashboard.payment_summary.failed_count}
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
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {dashboard.inventory_alerts.map((al: any) => (
                      <p key={al.variant_id} className="text-xs text-amber-300">
                        {al.product_name} ({al.sku}): {al.available} left (threshold {al.threshold})
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ORDERS */}
        {tab === "orders" && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadTabData("orders");
              }}
              className="flex flex-wrap gap-2 text-xs"
            >
              <input
                placeholder="Search order #, customer, email, phone..."
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                className="flex-1 min-w-[220px] bg-charcoal border border-white/15 px-3 py-2.5"
              />
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="bg-charcoal border border-white/15 px-3 py-2.5"
              >
                <option value="">All Statuses</option>
                {[
                  "Pending Payment",
                  "Authorized",
                  "Confirmed",
                  "Processing",
                  "Ready to Ship",
                  "Pickup Scheduled",
                  "Shipped",
                  "In Transit",
                  "Out for Delivery",
                  "Delivered",
                  "Return Requested",
                  "Returned",
                  "Cancelled",
                  "Refunded",
                  "Payment Failed",
                ].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
              <button type="submit" className="bg-gold text-obsidian px-4 py-2.5 uppercase font-semibold">
                Filter
              </button>
            </form>

            {orders.length === 0 ? (
              <p className="text-xs text-muted py-8 text-center bg-onyx border border-white/10">No matching orders found.</p>
            ) : (
              orders.map((o) => (
                <div
                  key={o.id}
                  className="p-5 bg-onyx border border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-gold">
                        {o.order_number} · ₹{o.total_amount.toFixed(2)} ({o.payment_method.toUpperCase()})
                      </p>
                      {o.risk_level && o.risk_level !== "low" && (
                        <span className="text-[10px] uppercase px-2 py-0.5 border border-amber-400/50 text-amber-300">
                          Risk: {o.risk_level}
                        </span>
                      )}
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
                        const res = await apiFetch<any>(`/admin/orders/${o.id}`, {}, token);
                        setSelectedOrderDetail(res.order);
                      }}
                      className="border border-white/25 px-3 py-2 uppercase hover:border-gold"
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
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
                        } catch (err) {
                          setStatusToast(err instanceof Error ? err.message : "Fulfillment failed");
                        }
                      }}
                      className="bg-gold text-obsidian px-3 py-2 uppercase font-semibold"
                    >
                      {o.awb_code ? "View / Sync AWB" : "Create Shiprocket AWB"}
                    </button>
                    <select
                      value={o.order_status}
                      onChange={async (e) => {
                        try {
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
                        } catch (err) {
                          setStatusToast(err instanceof Error ? err.message : "Status update failed");
                        }
                      }}
                      className="bg-charcoal border border-white/20 px-2 py-2"
                    >
                      {[
                        "Pending Payment",
                        "Authorized",
                        "Confirmed",
                        "Processing",
                        "Ready to Ship",
                        "Pickup Scheduled",
                        "Shipped",
                        "In Transit",
                        "Out for Delivery",
                        "Delivered",
                        "Return Requested",
                        "Returned",
                        "Cancelled",
                        "Refunded",
                        "Payment Failed",
                      ].map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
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
                        } catch (err) {
                          setStatusToast(err instanceof Error ? err.message : "Refund failed");
                        }
                      }}
                      className="border border-red-400/50 text-red-300 px-3 py-2 uppercase"
                    >
                      Refund
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* PRODUCTS */}
        {tab === "products" && (
          <div className="space-y-8">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch("/admin/products", { method: "POST", body: JSON.stringify(newProd) }, token);
                  setStatusToast(`Created product ${newProd.name}`);
                  loadTabData("products");
                } catch (err) {
                  setStatusToast(err instanceof Error ? err.message : "Create failed");
                }
              }}
              className="p-6 bg-onyx border border-gold/25 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
            >
              <h3 className="sm:col-span-3 font-serif text-2xl text-gold">Add New Fragrance</h3>
              <input placeholder="Slug (e.g. oud-velvet)" required value={newProd.slug} onChange={(e) => setNewProd({ ...newProd, slug: e.target.value })} className="bg-charcoal border border-white/15 p-2.5" />
              <input placeholder="Name" required value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} className="bg-charcoal border border-white/15 p-2.5" />
              <input placeholder="SKU" required value={newProd.sku} onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })} className="bg-charcoal border border-white/15 p-2.5" />
              <select value={newProd.category} onChange={(e) => setNewProd({ ...newProd, category: e.target.value })} className="bg-charcoal border border-white/15 p-2.5">
                <option value="For Him">For Him</option>
                <option value="For Her">For Her</option>
                <option value="Unisex">Unisex</option>
              </select>
              <input placeholder="Price (INR)" type="number" value={newProd.price} onChange={(e) => setNewProd({ ...newProd, price: Number(e.target.value) })} className="bg-charcoal border border-white/15 p-2.5" />
              <input placeholder="Initial Stock" type="number" value={newProd.initial_stock} onChange={(e) => setNewProd({ ...newProd, initial_stock: Number(e.target.value) })} className="bg-charcoal border border-white/15 p-2.5" />
              <input placeholder="Image URL" value={newProd.image_url} onChange={(e) => setNewProd({ ...newProd, image_url: e.target.value })} className="sm:col-span-2 bg-charcoal border border-white/15 p-2.5" />
              <label className="bg-charcoal border border-gold/30 p-2.5 text-center cursor-pointer text-gold hover:bg-gold hover:text-obsidian">
                {uploadingImg ? "Uploading..." : "Upload Image to Storage"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImageUpload(f, (url) => setNewProd((p) => ({ ...p, image_url: url })));
                  }}
                />
              </label>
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
                    <p className="font-serif text-xl text-ivory truncate">
                      {p.name} {!p.is_active && <span className="text-[10px] text-red-300">(Archived)</span>}
                    </p>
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
                          is_active: p.is_active,
                          is_bestseller: p.is_bestseller,
                          is_new_arrival: p.is_new_arrival,
                          price: p.variants[0]?.price ?? 799,
                          compare_at_price: p.variants[0]?.compare_at_price ?? 1299,
                          quantity_on_hand: p.variants[0]?.quantity_on_hand ?? 0,
                          image_url: p.images[0]?.image_url || "",
                          short_description: p.short_description || "",
                          meta_title: p.meta_title || "",
                          meta_description: p.meta_description || "",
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
                        await apiFetch(
                          `/admin/products/${p.id}`,
                          { method: "PATCH", body: JSON.stringify({ is_active: !p.is_active }) },
                          token
                        );
                        loadTabData("products");
                      }}
                      className="border border-white/25 px-3 py-1.5 uppercase"
                    >
                      {p.is_active ? "Archive" : "Activate"}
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
                          is_active: editingProd.is_active,
                          is_bestseller: editingProd.is_bestseller,
                          is_new_arrival: editingProd.is_new_arrival,
                          price: Number(editingProd.price),
                          compare_at_price: Number(editingProd.compare_at_price),
                          quantity_on_hand: Number(editingProd.quantity_on_hand),
                          image_url: editingProd.image_url,
                          short_description: editingProd.short_description,
                          meta_title: editingProd.meta_title,
                          meta_description: editingProd.meta_description,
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
                      <span className="text-muted uppercase">Primary Image URL or Upload</span>
                      <div className="flex gap-2">
                        <input value={editingProd.image_url} onChange={(e) => setEditingProd({ ...editingProd, image_url: e.target.value })} className="flex-1 bg-charcoal border border-white/15 p-2.5" />
                        <label className="border border-gold/40 px-3 py-2.5 text-gold cursor-pointer">
                          Upload
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleImageUpload(f, (url) => setEditingProd((prev: any) => ({ ...prev, image_url: url })));
                            }}
                          />
                        </label>
                      </div>
                    </label>
                    <label className="space-y-1">
                      <span className="text-muted uppercase">SEO Meta Title</span>
                      <input value={editingProd.meta_title} onChange={(e) => setEditingProd({ ...editingProd, meta_title: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5" />
                    </label>
                    <label className="space-y-1">
                      <span className="text-muted uppercase">SEO Meta Description</span>
                      <input value={editingProd.meta_description} onChange={(e) => setEditingProd({ ...editingProd, meta_description: e.target.value })} className="w-full bg-charcoal border border-white/15 p-2.5" />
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
                    <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={editingProd.is_bestseller} onChange={(e) => setEditingProd({ ...editingProd, is_bestseller: e.target.checked })} />
                        Best Seller
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={editingProd.is_new_arrival} onChange={(e) => setEditingProd({ ...editingProd, is_new_arrival: e.target.checked })} />
                        New Arrival
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={editingProd.is_active} onChange={(e) => setEditingProd({ ...editingProd, is_active: e.target.checked })} />
                        Active (Visible on Storefront)
                      </label>
                    </div>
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

        {/* COLLECTIONS */}
        {tab === "collections" && (
          <div className="space-y-6 text-xs">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch("/admin/collections", { method: "POST", body: JSON.stringify(newCol) }, token);
                  setStatusToast(`Saved collection ${newCol.name}`);
                  setNewCol({ name: "", description: "" });
                  loadTabData("collections");
                } catch (err) {
                  setStatusToast(err instanceof Error ? err.message : "Failed to save collection");
                }
              }}
              className="p-5 bg-onyx border border-gold/25 flex flex-wrap gap-3"
            >
              <input placeholder="Collection Name" required value={newCol.name} onChange={(e) => setNewCol({ ...newCol, name: e.target.value })} className="bg-charcoal border border-white/15 p-2.5 flex-1" />
              <input placeholder="Description" value={newCol.description} onChange={(e) => setNewCol({ ...newCol, description: e.target.value })} className="bg-charcoal border border-white/15 p-2.5 flex-1" />
              <button type="submit" className="bg-gold text-obsidian px-5 py-2.5 uppercase font-semibold">
                Save Collection
              </button>
            </form>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {collections.map((c) => (
                <div key={c.slug || c.name} className="p-5 bg-onyx border border-white/10 space-y-2">
                  <p className="font-serif text-2xl text-gold">{c.name}</p>
                  <p className="text-muted">{c.description || "Curated AZRANCE collection"}</p>
                  <p className="text-ivory/80">{c.product_count ?? 0} fragrances</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* INVENTORY */}
        {tab === "inventory" && (
          <div className="space-y-6 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-onyx border border-gold/25">
              <div>
                <p className="text-gold uppercase tracking-wider text-[10px]">Active Warehouse Location</p>
                <p className="text-sm font-semibold">
                  {warehouses[0]?.name || "Mumbai Atelier — Malad West"} ({warehouses[0]?.code || "BOM-MW"} · {warehouses[0]?.pincode || "400095"})
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiFetch<any>("/cron/expire-reservations", { method: "POST" }, token);
                    setStatusToast(`Released ${res.expired_orders_released} stale reservation(s).`);
                    loadTabData("inventory");
                  }}
                  className="border border-gold/40 px-3 py-2 text-gold uppercase hover:bg-gold hover:text-obsidian"
                >
                  Recover Stale Reservations
                </button>
                <button
                  type="button"
                  onClick={exportInventoryCsv}
                  className="bg-gold text-obsidian px-4 py-2 uppercase font-semibold"
                >
                  Export Inventory CSV
                </button>
              </div>
            </div>

            {adjustingInv && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiFetch(
                      `/admin/inventory/${adjustingInv.variant_id}/adjust`,
                      {
                        method: "POST",
                        body: JSON.stringify({
                          delta: Number(adjustingInv.delta),
                          note: adjustingInv.note,
                          low_stock_threshold: Number(adjustingInv.threshold),
                        }),
                      },
                      token
                    );
                    setStatusToast(`Adjusted ${adjustingInv.sku} by ${adjustingInv.delta}`);
                    setAdjustingInv(null);
                    loadTabData("inventory");
                  } catch (err) {
                    setStatusToast(err instanceof Error ? err.message : "Adjustment failed");
                  }
                }}
                className="p-5 bg-charcoal border border-gold/40 grid grid-cols-1 sm:grid-cols-4 gap-3"
              >
                <p className="sm:col-span-4 text-gold font-semibold">
                  Adjust Stock — {adjustingInv.product_name} ({adjustingInv.sku})
                </p>
                <label className="space-y-1">
                  <span className="text-muted uppercase">Delta (+ / -)</span>
                  <input type="number" value={adjustingInv.delta} onChange={(e) => setAdjustingInv({ ...adjustingInv, delta: Number(e.target.value) })} className="w-full bg-obsidian border border-white/15 p-2" />
                </label>
                <label className="space-y-1">
                  <span className="text-muted uppercase">Low-Stock Threshold</span>
                  <input type="number" min={0} value={adjustingInv.threshold} onChange={(e) => setAdjustingInv({ ...adjustingInv, threshold: Number(e.target.value) })} className="w-full bg-obsidian border border-white/15 p-2" />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-muted uppercase">Adjustment Reason</span>
                  <input required value={adjustingInv.note} onChange={(e) => setAdjustingInv({ ...adjustingInv, note: e.target.value })} placeholder="Restock batch / damage / audit..." className="w-full bg-obsidian border border-white/15 p-2" />
                </label>
                <div className="sm:col-span-4 flex gap-2 justify-end">
                  <button type="button" onClick={() => setAdjustingInv(null)} className="border border-white/20 px-4 py-2 uppercase">Cancel</button>
                  <button type="submit" className="bg-gold text-obsidian px-5 py-2 uppercase font-semibold">Apply Adjustment</button>
                </div>
              </form>
            )}

            <div className="space-y-3">
              {inventory.map((inv) => (
                <div key={inv.variant_id} className="p-4 bg-onyx border border-white/10 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-ivory">
                      {inv.product_name} ({inv.size_label}) · SKU: {inv.sku}
                    </p>
                    <p className="text-muted">
                      On Hand: {inv.quantity_on_hand} | Reserved: {inv.quantity_reserved} | Committed: {inv.quantity_committed ?? 0} | Available:{" "}
                      <span className={inv.is_out_of_stock ? "text-red-300 font-semibold" : inv.is_low_stock ? "text-amber-300 font-semibold" : "text-gold"}>
                        {inv.available}
                      </span>{" "}
                      (Threshold: {inv.low_stock_threshold})
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[25, 10, -1].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(
                              `/admin/inventory/${inv.variant_id}/adjust`,
                              {
                                method: "POST",
                                body: JSON.stringify({ delta, note: `Quick admin adjust ${delta}` }),
                              },
                              token
                            );
                            loadTabData("inventory");
                          } catch (err) {
                            setStatusToast(err instanceof Error ? err.message : "Failed");
                          }
                        }}
                        className="border border-gold/40 px-3 py-1.5 text-gold hover:bg-gold hover:text-obsidian"
                      >
                        {delta > 0 ? `+${delta}` : delta}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setAdjustingInv({
                          variant_id: inv.variant_id,
                          sku: inv.sku,
                          product_name: inv.product_name,
                          delta: 0,
                          note: "Manual stock count update",
                          threshold: inv.low_stock_threshold,
                        })
                      }
                      className="border border-white/25 px-3 py-1.5 uppercase hover:border-gold"
                    >
                      Custom Adjust
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {movements.length > 0 && (
              <div className="p-5 bg-onyx border border-white/10 space-y-2">
                <h3 className="font-serif text-xl text-gold">Recent Stock Movement Ledger</h3>
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {movements.map((m) => (
                    <div key={m.id} className="flex justify-between gap-4 border-b border-white/5 py-1.5">
                      <span>
                        <strong className="text-gold uppercase">{m.movement_type}</strong> ({m.quantity_delta > 0 ? `+${m.quantity_delta}` : m.quantity_delta}) → Balance {m.balance_after} · {m.note} · by {m.created_by}
                      </span>
                      <span className="text-muted shrink-0">{new Date(m.created_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* PAYMENTS & REFUNDS */}
        {tab === "payments" && (
          <div className="space-y-6 text-xs">
            <div className="space-y-3">
              {payments.map((p) => (
                <div key={p.id} className="p-4 bg-onyx border border-white/10 flex flex-wrap justify-between items-center gap-4">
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

            {refunds.length > 0 && (
              <div className="p-5 bg-onyx border border-white/10 space-y-2">
                <h3 className="font-serif text-xl text-gold">Refund History</h3>
                {refunds.map((r) => (
                  <div key={r.id} className="flex justify-between border-b border-white/10 pb-2">
                    <span>{r.order_number} · {r.razorpay_refund_id} · {r.refund_type} · {r.reason}</span>
                    <span className="text-gold">₹{r.amount.toFixed(2)} ({r.status})</span>
                  </div>
                ))}
              </div>
            )}

            {webhookEvents.length > 0 && (
              <div className="p-5 bg-onyx border border-gold/20 space-y-3">
                <h3 className="font-serif text-xl text-gold">Payment Webhook Event History</h3>
                <div className="space-y-2">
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
          <div className="space-y-3 text-xs">
            {shipments.map((s) => (
              <div key={s.id} className="p-4 bg-onyx border border-white/10 space-y-3">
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
                    {s.status !== "Cancelled" && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/admin/orders/${s.order_id}/shiprocket/cancel`, { method: "POST" }, token);
                          setStatusToast(`Cancelled shipment for ${s.order_number}`);
                          loadTabData("shipping");
                        }}
                        className="border border-red-400/40 text-red-300 px-2.5 py-1 uppercase"
                      >
                        Cancel
                      </button>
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
          <div className="space-y-3 text-xs">
            {codList.map((c) => (
              <div key={c.id} className="p-4 bg-onyx border border-white/10 flex justify-between items-center">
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
          <div className="space-y-3 text-xs">
            {returnsList.map((r) => (
              <div key={r.id} className="p-4 bg-onyx border border-white/10 flex flex-wrap justify-between items-center gap-4">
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
          <div className="space-y-3 text-xs">
            {reviews.map((rev) => (
              <div key={rev.id} className="p-4 bg-onyx border border-white/10 flex justify-between items-center gap-4">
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
          <div className="space-y-6 text-xs">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch(
                  "/admin/coupons",
                  {
                    method: "POST",
                    body: JSON.stringify({
                      ...newCoupon,
                      usage_limit: newCoupon.usage_limit ? Number(newCoupon.usage_limit) : null,
                    }),
                  },
                  token
                );
                loadTabData("coupons");
              }}
              className="p-5 bg-onyx border border-gold/25 flex flex-wrap gap-3"
            >
              <input placeholder="Code" required value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value })} className="bg-charcoal border border-white/15 p-2.5" />
              <select value={newCoupon.discount_type} onChange={(e) => setNewCoupon({ ...newCoupon, discount_type: e.target.value })} className="bg-charcoal border border-white/15 p-2.5">
                <option value="percentage">Percentage</option>
                <option value="fixed">Fixed INR</option>
              </select>
              <input type="number" placeholder="Value" value={newCoupon.discount_value} onChange={(e) => setNewCoupon({ ...newCoupon, discount_value: Number(e.target.value) })} className="bg-charcoal border border-white/15 p-2.5" />
              <input type="number" placeholder="Min Order" value={newCoupon.min_order_amount} onChange={(e) => setNewCoupon({ ...newCoupon, min_order_amount: Number(e.target.value) })} className="bg-charcoal border border-white/15 p-2.5" />
              <input type="number" placeholder="Usage Limit (opt)" value={newCoupon.usage_limit} onChange={(e) => setNewCoupon({ ...newCoupon, usage_limit: e.target.value })} className="bg-charcoal border border-white/15 p-2.5" />
              <button type="submit" className="bg-gold text-obsidian px-5 py-2.5 uppercase font-semibold">
                Create Coupon
              </button>
            </form>
            {coupons.map((c) => (
              <div key={c.id} className="p-4 bg-onyx border border-white/10 flex flex-wrap justify-between items-center gap-3">
                <div>
                  <span className="text-gold font-semibold">{c.code}</span>{" "}
                  <span className="text-muted">({c.is_active ? "Active" : "Paused"})</span>
                </div>
                <div className="flex items-center gap-4">
                  <span>
                    {c.discount_type === "percentage" ? `${c.discount_value}%` : `₹${c.discount_value}`} · Min ₹{c.min_order_amount} · Used {c.times_used}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/admin/coupons/${c.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !c.is_active }) }, token);
                      loadTabData("coupons");
                    }}
                    className="border border-white/25 px-2.5 py-1 uppercase"
                  >
                    {c.is_active ? "Pause" : "Enable"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* CUSTOMERS, NEWSLETTER & INQUIRIES */}
        {tab === "customers" && (
          <div className="space-y-6 text-xs">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadTabData("customers");
              }}
              className="flex gap-2"
            >
              <input
                placeholder="Search customer name, email, or phone..."
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                className="flex-1 bg-charcoal border border-white/15 px-3 py-2.5"
              />
              <button type="submit" className="bg-gold text-obsidian px-5 py-2.5 uppercase font-semibold">
                Search
              </button>
            </form>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-5 bg-onyx border border-white/10 space-y-3">
                <h3 className="font-serif text-2xl text-gold">Customers ({customers.length})</h3>
                {customers.map((c) => (
                  <div key={c.id} className="border-b border-white/10 py-2.5 space-y-1">
                    <div className="flex justify-between">
                      <span className="font-semibold text-ivory">
                        {c.full_name} <span className="text-[10px] text-gold border border-gold/30 px-1.5 py-0.5 ml-1">{c.segment}</span>
                      </span>
                      <span className="text-gold">₹{(c.total_spent ?? 0).toFixed(0)} ({c.order_count ?? 0} orders)</span>
                    </div>
                    <p className="text-muted">{c.email} · {c.phone || "No phone"}</p>
                  </div>
                ))}
              </div>
              <div className="space-y-6">
                <div className="p-5 bg-onyx border border-white/10 space-y-2">
                  <h3 className="font-serif text-2xl text-gold">Newsletter ({subscribers.length})</h3>
                  {subscribers.map((s) => (
                    <div key={s.id} className="border-b border-white/10 py-2">
                      {s.email} ({s.source})
                    </div>
                  ))}
                </div>
                <div className="p-5 bg-onyx border border-white/10 space-y-2">
                  <h3 className="font-serif text-2xl text-gold">Concierge Inquiries ({inquiries.length})</h3>
                  {inquiries.map((inq) => (
                    <div key={inq.id} className="border-b border-white/10 py-2">
                      <p className="text-ivory font-medium">{inq.name} ({inq.email})</p>
                      <p className="text-muted">{inq.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS & INTEGRATIONS */}
        {tab === "settings" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch(
                  "/admin/settings/shipping_policy",
                  { method: "PUT", body: JSON.stringify({ value: policyForm }) },
                  token
                );
                setStatusToast("Store shipping & COD policy saved.");
              }}
              className="p-6 bg-onyx border border-gold/25 space-y-4"
            >
              <h3 className="font-serif text-2xl text-gold">Shipping &amp; COD Policy</h3>
              <label className="block space-y-1">
                <span className="text-muted uppercase">Free Shipping Threshold (INR)</span>
                <input type="number" value={policyForm.free_shipping_threshold} onChange={(e) => setPolicyForm({ ...policyForm, free_shipping_threshold: Number(e.target.value) })} className="w-full bg-charcoal border border-white/15 p-2.5" />
              </label>
              <label className="block space-y-1">
                <span className="text-muted uppercase">Standard Flat Shipping Fee (INR)</span>
                <input type="number" value={policyForm.flat_shipping_fee} onChange={(e) => setPolicyForm({ ...policyForm, flat_shipping_fee: Number(e.target.value) })} className="w-full bg-charcoal border border-white/15 p-2.5" />
              </label>
              <label className="block space-y-1">
                <span className="text-muted uppercase">COD Handling Fee (INR)</span>
                <input type="number" value={policyForm.cod_fee} onChange={(e) => setPolicyForm({ ...policyForm, cod_fee: Number(e.target.value) })} className="w-full bg-charcoal border border-white/15 p-2.5" />
              </label>
              <label className="block space-y-1">
                <span className="text-muted uppercase">COD Max Order Limit (INR)</span>
                <input type="number" value={policyForm.cod_max_order_amount} onChange={(e) => setPolicyForm({ ...policyForm, cod_max_order_amount: Number(e.target.value) })} className="w-full bg-charcoal border border-white/15 p-2.5" />
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={policyForm.cod_enabled} onChange={(e) => setPolicyForm({ ...policyForm, cod_enabled: e.target.checked })} />
                Enable Cash on Delivery
              </label>
              <button type="submit" className="bg-gold text-obsidian px-6 py-2.5 uppercase font-semibold">
                Save Policy
              </button>
            </form>

            <div className="space-y-6">
              {integrations && (
                <div className="p-6 bg-onyx border border-white/10 space-y-2">
                  <h3 className="font-serif text-2xl text-gold">Integration Diagnostics</h3>
                  <p>Razorpay Mode: <strong className="text-gold uppercase">{integrations.razorpay_mode}</strong> (Keys: {integrations.razorpay_configured ? "Configured" : "Pending"})</p>
                  <p>Shiprocket Mode: <strong className="text-gold uppercase">{integrations.shiprocket_mode}</strong> (Credentials: {integrations.shiprocket_configured ? "Configured" : "Pending"})</p>
                  <p>Email Provider: <strong className="text-gold uppercase">{integrations.email_provider}</strong> (Configured: {integrations.email_configured ? "Yes" : "Pending"})</p>
                  <p>WhatsApp Cloud API: {integrations.whatsapp_configured ? "Configured" : "Pending"}</p>
                </div>
              )}

              <div className="p-6 bg-onyx border border-white/10 space-y-2 max-h-72 overflow-y-auto">
                <h3 className="font-serif text-2xl text-gold">Recent Notification Dispatches</h3>
                {notifications.map((n) => (
                  <div key={n.id} className="border-b border-white/10 py-1.5">
                    <p className="text-ivory">{n.channel.toUpperCase()} · {n.event_type} → {n.recipient} (<span className="text-gold">{n.status}</span>)</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* SHOPIFY CSV MIGRATION */}
        {tab === "migration" && (
          <div className="p-6 bg-onyx border border-gold/25 space-y-6 text-xs">
            <h2 className="font-serif text-3xl text-gold">Shopify Independent Migration Tools</h2>
            <p className="text-muted">
              Import historical Shopify CSV exports directly into Supabase PostgreSQL with zero ongoing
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

      <OrderDetailModal
        order={selectedOrderDetail}
        onClose={() => setSelectedOrderDetail(null)}
      />
    </div>
  );
}
