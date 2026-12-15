"use client";

import React from "react";
import { X } from "lucide-react";

export function SalesBarChart({
  data,
}: {
  data: Array<{ date: string; revenue: number; orders: number }>;
}) {
  const maxRev = Math.max(1, ...data.map((d) => d.revenue));
  return (
    <div className="p-6 bg-onyx border border-white/10 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-2xl text-gold">14-Day Revenue Trend</h2>
        <span className="text-[11px] text-muted uppercase tracking-wider">INR Sales</span>
      </div>
      <div className="flex items-end gap-1.5 h-36 pt-4">
        {data.map((d) => {
          const pct = Math.max(4, Math.round((d.revenue / maxRev) * 100));
          return (
            <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group">
              <div
                title={`${d.date}: ₹${d.revenue.toFixed(0)} (${d.orders} orders)`}
                className="w-full bg-gold/25 border-t-2 border-gold group-hover:bg-gold/50 transition-colors"
                style={{ height: `${pct}%` }}
              />
              <span className="text-[9px] text-muted hidden sm:block">
                {d.date.slice(5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function OrderDetailModal({
  order,
  onClose,
}: {
  order: any;
  onClose: () => void;
}) {
  if (!order) return null;
  const items = order.order_items || order.items || [];
  const history = (order.order_status_history || []).slice().sort(
    (a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
  const payments = order.payments || [];
  const shipments = order.shipments || [];
  const refunds = order.refunds || [];

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-onyx border border-gold/40 p-6 space-y-6 text-xs">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <p className="text-[10px] tracking-luxury uppercase text-gold">Order Inspection</p>
            <h3 className="font-serif text-3xl text-ivory">{order.order_number}</h3>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-muted hover:text-gold">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-charcoal/50 border border-white/10 space-y-1">
            <p className="text-gold uppercase tracking-wider text-[10px]">Customer</p>
            <p className="font-semibold text-ivory">{order.customer_name}</p>
            <p className="text-muted">{order.customer_email}</p>
            <p className="text-muted">{order.customer_phone}</p>
          </div>
          <div className="p-4 bg-charcoal/50 border border-white/10 space-y-1">
            <p className="text-gold uppercase tracking-wider text-[10px]">Shipping Address</p>
            <p className="text-ivory/85">
              {order.shipping_house_building}, {order.shipping_street}
            </p>
            {order.shipping_landmark && <p className="text-muted">{order.shipping_landmark}</p>}
            <p className="text-muted">
              {order.shipping_city}, {order.shipping_state} – {order.shipping_pincode}
            </p>
          </div>
          <div className="p-4 bg-charcoal/50 border border-white/10 space-y-1">
            <p className="text-gold uppercase tracking-wider text-[10px]">Totals &amp; Status</p>
            <p>Subtotal: ₹{Number(order.subtotal).toFixed(2)}</p>
            <p>Discount: −₹{Number(order.discount_amount || 0).toFixed(2)}</p>
            <p>Shipping: ₹{Number(order.shipping_charge || 0).toFixed(2)} | COD: ₹{Number(order.cod_fee || 0).toFixed(2)}</p>
            <p className="text-gold font-semibold text-sm pt-1">
              Total: ₹{Number(order.total_amount).toFixed(2)}
            </p>
          </div>
        </div>

        <div className="p-4 bg-charcoal/40 border border-white/10 space-y-2">
          <p className="text-gold uppercase tracking-wider text-[10px]">Ordered Items</p>
          {items.map((it: any, idx: number) => (
            <div key={idx} className="flex justify-between border-b border-white/5 py-1.5">
              <span>
                {it.product_name || it.name} ({it.variant_label || "50 ml"}) · SKU: {it.sku} × {it.quantity || it.qty}
              </span>
              <span className="text-gold">₹{Number(it.line_total ?? (it.unit_price * (it.quantity || it.qty))).toFixed(2)}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 bg-charcoal/40 border border-white/10 space-y-2">
            <p className="text-gold uppercase tracking-wider text-[10px]">Payments &amp; Refunds</p>
            {payments.map((p: any) => (
              <div key={p.id} className="border-b border-white/5 pb-1">
                <p>{p.provider.toUpperCase()} ({p.status}) — ₹{Number(p.amount).toFixed(2)}</p>
                <p className="text-muted">Order: {p.razorpay_order_id || "—"} | Pay: {p.razorpay_payment_id || "—"}</p>
              </div>
            ))}
            {refunds.map((r: any) => (
              <p key={r.id} className="text-amber-300">
                Refund {r.razorpay_refund_id}: ₹{Number(r.amount).toFixed(2)} ({r.status})
              </p>
            ))}
          </div>

          <div className="p-4 bg-charcoal/40 border border-white/10 space-y-2">
            <p className="text-gold uppercase tracking-wider text-[10px]">Shipments</p>
            {shipments.length === 0 ? (
              <p className="text-muted">No shipment created yet.</p>
            ) : (
              shipments.map((s: any) => (
                <div key={s.id} className="space-y-1">
                  <p>{s.courier_name} · {s.status} ({s.shipment_type})</p>
                  <p className="text-muted">AWB: {s.awb_code || "Pending"} · SR ID: {s.shiprocket_shipment_id}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="p-4 bg-charcoal/40 border border-white/10 space-y-2">
          <p className="text-gold uppercase tracking-wider text-[10px]">Order Timeline</p>
          {history.map((h: any, i: number) => (
            <div key={i} className="flex justify-between gap-4 border-l border-gold/40 pl-3 py-1">
              <span>
                <strong className="text-gold">{h.order_status}</strong> — {h.note} <span className="text-muted">({h.actor})</span>
              </span>
              <span className="text-muted shrink-0">{new Date(h.created_at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
