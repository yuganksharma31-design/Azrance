"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Script from "next/script";
import { Package, RotateCcw, Truck } from "lucide-react";
import { apiFetch } from "@/lib/api";

export default function OrderTrackingPage() {
  const params = useParams<{ orderNumber: string }>();
  const orderNumber = params.orderNumber;
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [returnItemId, setReturnItemId] = useState<number | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [showCancel, setShowCancel] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  async function loadOrder() {
    setLoading(true);
    try {
      const res = await apiFetch<{ order: any }>(`/orders/${orderNumber}`);
      setOrder(res.order);
      const firstReturnable = (res.order?.items || []).find((it: any) => it.is_returnable);
      if (firstReturnable) setReturnItemId(firstReturnable.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order not found");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrder();
  }, [orderNumber]);

  async function handleCancelOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;
    setActionMsg(null);
    try {
      const res = await apiFetch<{ order_status: string }>(
        `/orders/${order.order_number}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({
            email: order.customer_email,
            reason: cancelReason || "Cancelled by customer",
          }),
        }
      );
      setActionMsg(`Order cancelled (${res.order_status}).`);
      setShowCancel(false);
      loadOrder();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Could not cancel order");
    }
  }

  async function handleReturnRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!order || !order.items?.length) return;
    setActionMsg(null);
    try {
      const selectedItemId = returnItemId ?? order.items[0].id;
      const res = await apiFetch<{ rma_number: string; status: string }>("/returns", {
        method: "POST",
        body: JSON.stringify({
          order_number: order.order_number,
          email: order.customer_email,
          reason: returnReason,
          items: [{ order_item_id: selectedItemId, quantity: 1 }],
        }),
      });
      setActionMsg(`Return requested: ${res.rma_number} (${res.status})`);
      loadOrder();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Return request rejected");
    }
  }

  async function handleRetryPayment() {
    if (!order) return;
    setActionMsg(null);
    try {
      const retry = await apiFetch<any>(`/payments/razorpay/retry/${order.order_number}`, {
        method: "POST",
      });
      if (retry?.razorpay?.mode === "mock") {
        await apiFetch(`/payments/razorpay/mock-complete/${order.order_number}`, {
          method: "POST",
        });
        setActionMsg("Payment completed and verified.");
        loadOrder();
        return;
      }
      if (typeof window !== "undefined" && (window as any).Razorpay) {
        const rzp = new (window as any).Razorpay({
          key: retry.razorpay.key_id,
          amount: retry.razorpay.amount_paise,
          currency: retry.razorpay.currency,
          name: "AZRANCE — Taha'if of Love",
          description: `Retry Order ${order.order_number}`,
          order_id: retry.razorpay.order_id,
          handler: async (resp: any) => {
            await apiFetch("/payments/razorpay/verify", {
              method: "POST",
              body: JSON.stringify({
                order_number: order.order_number,
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature,
              }),
            });
            setActionMsg("Payment verified.");
            loadOrder();
          },
        });
        rzp.open();
      } else {
        setActionMsg("Razorpay checkout is loading. Please try again in a moment.");
      }
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Could not retry payment");
    }
  }

  async function handleRefreshTracking() {
    if (!order) return;
    try {
      await apiFetch(`/shipping/track/${order.order_number}`);
      await loadOrder();
      setActionMsg("Tracking status refreshed.");
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Could not refresh tracking");
    }
  }

  if (loading) {
    return (
      <div className="pt-36 pb-24 bg-obsidian min-h-screen text-center text-muted">
        Loading order {orderNumber}...
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="pt-36 pb-24 bg-obsidian min-h-screen text-center space-y-4">
        <p className="font-serif text-3xl text-ivory">{error || "Order not found"}</p>
        <Link href="/collections" className="text-gold underline text-xs uppercase tracking-luxury">
          Return to Collection
        </Link>
      </div>
    );
  }

  return (
    <div className="pt-32 pb-24 bg-obsidian min-h-screen text-ivory">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      <div className="max-w-5xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="border-b border-gold/20 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs tracking-[0.3em] uppercase text-gold">Order Tracking &amp; Details</p>
            <h1 className="font-serif text-4xl text-ivory mt-1">{order.order_number}</h1>
          </div>
          <div className="flex flex-wrap gap-2 text-xs uppercase tracking-wider">
            <span className="px-3 py-1.5 border border-gold/40 text-gold">
              Order: {order.order_status}
            </span>
            <span className="px-3 py-1.5 border border-white/20 text-ivory/80">
              Payment:{" "}
              {order.payment_method === "cod"
                ? order.payment_status === "cod_collected"
                  ? "COD Collected"
                  : "COD Pending Collection"
                : order.payment_status}
            </span>
            <span className="px-3 py-1.5 border border-white/20 text-ivory/80">
              Shipping: {order.shipping_status}
            </span>
          </div>
        </div>

        {order.order_status === "Payment Failed" && order.payment_method === "razorpay" && (
          <div className="p-5 bg-onyx border border-gold/40 flex items-center justify-between gap-4">
            <p className="text-sm">Your previous payment attempt failed. Retry payment securely.</p>
            <button
              type="button"
              onClick={handleRetryPayment}
              className="bg-gold text-obsidian px-6 py-2.5 text-xs uppercase tracking-luxury font-semibold"
            >
              Retry Payment
            </button>
          </div>
        )}

        {actionMsg && (
          <div className="p-4 border border-gold/40 bg-charcoal text-sm text-gold">{actionMsg}</div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="p-6 bg-onyx border border-white/10 space-y-3">
            <h2 className="font-serif text-2xl flex items-center gap-2">
              <Package className="w-5 h-5 text-gold" />
              Items Ordered
            </h2>
            {order.items.map((it: any) => (
              <div key={it.id} className="flex justify-between text-sm border-b border-white/10 pb-2">
                <span>
                  {it.product_name} ({it.variant_label}) × {it.quantity}
                </span>
                <span className="text-gold">₹{it.line_total.toFixed(2)}</span>
              </div>
            ))}
            <div className="pt-2 space-y-1 text-xs text-muted">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{order.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Shipping</span>
                <span>₹{order.shipping_charge.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-base text-gold font-medium pt-2">
                <span>Total</span>
                <span>₹{order.total_amount.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <div className="p-6 bg-onyx border border-white/10 space-y-3">
            <h2 className="font-serif text-2xl flex items-center gap-2">
              <Truck className="w-5 h-5 text-gold" />
              Shipment &amp; Delivery
            </h2>
            <p className="text-sm text-ivory/85">
              {order.customer_name} · {order.customer_phone}
            </p>
            <p className="text-xs text-muted">
              {order.shipping_address.house_building}, {order.shipping_address.street},{" "}
              {order.shipping_address.city}, {order.shipping_address.state} –{" "}
              {order.shipping_address.pincode}
            </p>
            {(order.selected_courier_name || order.estimated_delivery_date) && (
              <div className="text-xs text-ivory/80 space-y-1">
                {order.selected_courier_name && (
                  <p>
                    Selected Courier: <span className="text-gold">{order.selected_courier_name}</span>
                  </p>
                )}
                {order.estimated_delivery_date && (
                  <p>
                    Estimated Delivery: <span className="text-gold">{order.estimated_delivery_date}</span>
                  </p>
                )}
              </div>
            )}
            {order.shipments?.length > 0 ? (
              <div className="pt-3 border-t border-white/10 space-y-2 text-xs">
                <p>
                  Courier: <span className="text-gold">{order.shipments[0].courier_name}</span>
                </p>
                <p>AWB: {order.shipments[0].awb_code || "Pending"}</p>
                <p>Status: {order.shipments[0].status}</p>
                <div className="flex flex-wrap gap-4 pt-1">
                  {order.shipments[0].tracking_url && (
                    <a
                      href={order.shipments[0].tracking_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-gold underline"
                    >
                      Open Courier Tracking →
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleRefreshTracking}
                    className="text-ivory/80 underline hover:text-gold"
                  >
                    Refresh Live Tracking
                  </button>
                </div>
                {order.shipments[0].events?.length > 0 && (
                  <div className="pt-3 space-y-2 border-t border-white/10">
                    <p className="text-[11px] uppercase tracking-wider text-gold">Shipment Scans</p>
                    {order.shipments[0].events.map((ev: any, idx: number) => (
                      <div key={idx} className="text-[11px] text-ivory/80 border-l border-gold/40 pl-3">
                        <span className="text-gold">{ev.status}</span> — {ev.activity}
                        {ev.location ? ` (${ev.location})` : ""} ·{" "}
                        <span className="text-muted">{new Date(ev.event_time).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted pt-2">Shipment is being prepared by our Mumbai atelier.</p>
            )}
          </div>
        </div>

        {/* Order Timeline */}
        <div className="p-6 bg-onyx border border-white/10 space-y-4">
          <h2 className="font-serif text-2xl">Order Timeline</h2>
          <div className="space-y-3">
            {order.timeline.map((ev: any, idx: number) => (
              <div key={idx} className="flex gap-4 text-xs border-l-2 border-gold/40 pl-4 py-1">
                <span className="text-muted w-40 shrink-0">
                  {new Date(ev.created_at).toLocaleString()}
                </span>
                <div>
                  <span className="text-gold font-medium">{ev.order_status}</span>
                  {ev.note && <p className="text-ivory/75 mt-0.5">{ev.note}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Pre-dispatch cancellation */}
        {["Pending Payment", "Payment Failed", "Confirmed", "Processing"].includes(order.order_status) &&
          !["shipped", "in_transit", "out_for_delivery", "delivered"].includes(order.shipping_status) && (
            <div className="p-5 bg-onyx border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted">Need to cancel before dispatch?</p>
                <button
                  type="button"
                  onClick={() => setShowCancel((v) => !v)}
                  className="text-xs text-red-300 border border-red-400/40 px-3 py-1.5 uppercase"
                >
                  {showCancel ? "Keep Order" : "Cancel Order"}
                </button>
              </div>
              {showCancel && (
                <form onSubmit={handleCancelOrder} className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Reason for cancellation..."
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    className="flex-1 bg-charcoal border border-white/15 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="bg-red-500/80 text-white px-5 py-2 text-xs uppercase font-semibold"
                  >
                    Confirm Cancellation
                  </button>
                </form>
              )}
            </div>
          )}

        {/* Return Request (shown if delivered) */}
        {order.order_status === "Delivered" && (
          <form onSubmit={handleReturnRequest} className="p-6 bg-onyx border border-gold/25 space-y-4">
            <h2 className="font-serif text-2xl flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-gold" />
              Request Return (5-Day Policy)
            </h2>
            <p className="text-xs text-muted">
              Only unopened, unused 50 ml fragrances in original sealed packaging qualify within 5
              days of delivery. 8 ml paid testers are non-returnable.
            </p>
            {order.items?.length > 1 && (
              <select
                value={returnItemId ?? order.items[0].id}
                onChange={(e) => setReturnItemId(Number(e.target.value))}
                className="w-full bg-charcoal border border-white/15 px-3 py-2.5 text-sm"
              >
                {order.items.map((it: any) => (
                  <option key={it.id} value={it.id}>
                    {it.product_name} ({it.variant_label}) {it.is_returnable ? "" : "— Non-returnable"}
                  </option>
                ))}
              </select>
            )}
            <textarea
              required
              minLength={5}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="Reason for return..."
              className="w-full bg-charcoal border border-white/15 p-3 text-sm"
            />
            <button
              type="submit"
              className="border border-gold text-gold px-6 py-2.5 text-xs uppercase tracking-luxury hover:bg-gold hover:text-obsidian"
            >
              Submit Return Request
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
