"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { CheckCircle2, CreditCard, MapPin, PackageCheck, ShieldCheck, Truck } from "lucide-react";
import { apiFetch, getOrCreateCartSession } from "@/lib/api";
import { useCartStore } from "@/lib/cart-store";
import { CourierOption } from "@/lib/types";

declare global {
  interface Window {
    Razorpay?: any;
  }
}

export default function CheckoutPage() {
  const { cart, fetchCart } = useCartStore();
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [idempotencyKey] = useState(
    () => "idem_" + Math.random().toString(36).slice(2) + Date.now().toString(36)
  );

  // Step 1: Customer details
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(true);
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);

  // Step 2: Address
  const [house, setHouse] = useState("");
  const [street, setStreet] = useState("");
  const [landmark, setLandmark] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [country, setCountry] = useState("India");
  const [saveAddress, setSaveAddress] = useState(true);

  // Step 3: Shipping
  const [serviceability, setServiceability] = useState<{
    serviceable: boolean;
    cod_available: boolean;
    reason?: string;
    couriers: CourierOption[];
    mode?: string;
  } | null>(null);
  const [selectedCourier, setSelectedCourier] = useState<CourierOption | null>(null);
  const [checkingPin, setCheckingPin] = useState(false);

  // Step 4: Payment & Quote
  const [paymentMethod, setPaymentMethod] = useState<"razorpay" | "cod">("razorpay");
  const [quote, setQuote] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Step 5: Confirmation
  const [confirmedOrder, setConfirmedOrder] = useState<any>(null);
  const [pendingOrderData, setPendingOrderData] = useState<any>(null);

  useEffect(() => {
    fetchCart();
    const tok = typeof window !== "undefined" ? window.localStorage.getItem("azrance_customer_token") : null;
    apiFetch<any>("/auth/me", {}, tok)
      .then((me) => {
        if (me?.email) {
          setFullName((prev) => prev || me.full_name || "");
          setEmail((prev) => prev || me.email || "");
          setPhone((prev) => prev || me.phone || "");
          if (Array.isArray(me.addresses) && me.addresses.length > 0) {
            setSavedAddresses(me.addresses);
            const def = me.addresses.find((a: any) => a.is_default) || me.addresses[0];
            if (def) {
              setHouse((prev) => prev || def.house_building || "");
              setStreet((prev) => prev || def.street || "");
              setLandmark((prev) => prev || def.landmark || "");
              setCity((prev) => prev || def.city || "");
              setStateName((prev) => prev || def.state || "");
              setPincode((prev) => prev || def.pincode || "");
            }
          }
        }
      })
      .catch(() => {
        // Guest checkout is supported
      });
  }, [fetchCart]);

  const authToken = useMemo(
    () => (typeof window !== "undefined" ? window.localStorage.getItem("azrance_customer_token") : null),
    []
  );

  async function refreshQuote(pm: "razorpay" | "cod" = paymentMethod, courier = selectedCourier) {
    if (!cart || cart.items.length === 0) return;
    try {
      const q = await apiFetch<any>("/checkout/quote", {
        method: "POST",
        body: JSON.stringify({
          session_token: getOrCreateCartSession(),
          pincode: pincode || undefined,
          payment_method: pm,
          courier_id: courier?.courier_company_id,
          coupon_code: cart.coupon_code,
        }),
      });
      setQuote(q);
      if (q.serviceability) {
        setServiceability(q.serviceability);
        if (!courier && q.serviceability.couriers?.length) {
          setSelectedCourier(q.serviceability.couriers[0]);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not calculate quote");
    }
  }

  async function handleCheckShipping() {
    setErrorMsg(null);
    setCheckingPin(true);
    try {
      const totalGrams = (cart?.items || []).reduce((acc, i) => acc + i.quantity * 280, 0) || 280;
      const res = await apiFetch<any>(
        `/shipping/serviceability?pincode=${encodeURIComponent(pincode)}&weight_grams=${totalGrams}&cod=${
          paymentMethod === "cod"
        }&contains_alcohol=true`
      );
      setServiceability(res);
      if (res.serviceable && res.couriers?.length) {
        setSelectedCourier(res.couriers[0]);
        await refreshQuote(paymentMethod, res.couriers[0]);
      } else {
        setSelectedCourier(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Serviceability check failed");
    } finally {
      setCheckingPin(false);
    }
  }

  async function handlePlaceOrder() {
    setErrorMsg(null);
    setBusy(true);
    try {
      const created = await apiFetch<any>(
        "/checkout/create-order",
        {
          method: "POST",
          body: JSON.stringify({
            session_token: getOrCreateCartSession(),
            idempotency_key: idempotencyKey,
            customer_name: fullName,
            customer_email: email,
            customer_phone: phone,
            whatsapp_opt_in: whatsappOptIn,
            save_address: saveAddress,
            shipping_house_building: house,
            shipping_street: street,
            shipping_landmark: landmark || undefined,
            shipping_city: city,
            shipping_state: stateName,
            shipping_pincode: pincode,
            shipping_country: country,
            payment_method: paymentMethod,
            selected_courier_id: selectedCourier?.courier_company_id,
            selected_courier_name: selectedCourier?.courier_name,
            coupon_code: cart?.coupon_code,
          }),
        },
        authToken
      );

      if (paymentMethod === "cod") {
        setConfirmedOrder(created.order);
        await fetchCart();
        setStep(5);
        setBusy(false);
        return;
      }

      setPendingOrderData(created);
      const rzpCfg = created.razorpay;

      if (rzpCfg?.mode === "mock") {
        setBusy(false);
        return;
      }

      if (!window.Razorpay) {
        setErrorMsg("Razorpay Checkout script is still loading. Please click Retry Razorpay Checkout below.");
        setBusy(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: rzpCfg.key_id,
        amount: rzpCfg.amount_paise,
        currency: rzpCfg.currency,
        name: rzpCfg.name,
        description: rzpCfg.description,
        order_id: rzpCfg.order_id,
        prefill: rzpCfg.prefill,
        theme: { color: "#C6A66B" },
        handler: async (resp: any) => {
          try {
            const ver = await apiFetch<any>("/payments/razorpay/verify", {
              method: "POST",
              body: JSON.stringify({
                order_number: created.order.order_number,
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature,
              }),
            });
            setConfirmedOrder({ ...created.order, ...ver });
            await fetchCart();
            setStep(5);
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : "Payment verification failed");
          }
        },
        modal: {
          ondismiss: async () => {
            await apiFetch("/payments/razorpay/failure", {
              method: "POST",
              body: JSON.stringify({
                order_number: created.order.order_number,
                razorpay_order_id: rzpCfg.order_id,
                reason: "Checkout closed by customer",
              }),
            });
            setErrorMsg("Payment was cancelled. You can retry payment securely.");
          },
        },
      });
      rzp.open();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not place order");
    } finally {
      setBusy(false);
    }
  }

  async function handleMockRazorpayComplete(method: string) {
    if (!pendingOrderData) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<any>(
        `/payments/razorpay/mock-complete/${pendingOrderData.order.order_number}?method=${method}`,
        { method: "POST" }
      );
      setConfirmedOrder({ ...pendingOrderData.order, ...res });
      setPendingOrderData(null);
      await fetchCart();
      setStep(5);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Mock payment failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      <div className="pt-32 pb-24 bg-obsidian min-h-screen text-ivory">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
          <div className="border-b border-gold/20 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs tracking-[0.3em] uppercase text-gold">
                AZRANCE Private Checkout
              </p>
              <h1 className="font-serif text-4xl sm:text-5xl mt-1">Complete Your Order</h1>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted">
              <ShieldCheck className="w-4 h-4 text-gold" />
              <span>256-bit Encrypted · Razorpay &amp; Shiprocket Verified</span>
            </div>
          </div>

          {/* 5-Step Progress Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[10px] sm:text-xs tracking-wider sm:tracking-luxury uppercase">
            {[
              { n: 1, label: "1. Details" },
              { n: 2, label: "2. Address" },
              { n: 3, label: "3. Shipping" },
              { n: 4, label: "4. Payment" },
              { n: 5, label: "5. Confirmed" },
            ].map((s) => (
              <div
                key={s.n}
                className={`py-2.5 px-2 text-center border ${
                  step === s.n
                    ? "border-gold bg-gold text-obsidian font-semibold"
                    : step > s.n
                    ? "border-gold/50 text-gold"
                    : "border-white/10 text-muted"
                }`}
              >
                {s.label}
              </div>
            ))}
          </div>

          {errorMsg && (
            <div className="p-4 border border-red-500/50 bg-red-950/30 text-sm text-red-200">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-8">
              {/* STEP 1 */}
              {step === 1 && (
                <div className="p-6 sm:p-8 bg-onyx border border-gold/20 space-y-5">
                  <h2 className="font-serif text-3xl">Step 1 — Customer Details</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs uppercase tracking-wider text-gold mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase tracking-wider text-gold mb-1">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase tracking-wider text-gold mb-1">
                        Mobile Number *
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                        className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-3 text-xs text-ivory/80 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={whatsappOptIn}
                      onChange={(e) => setWhatsappOptIn(e.target.checked)}
                      className="accent-gold"
                    />
                    Receive order &amp; live Shiprocket tracking updates via WhatsApp.
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (!fullName.trim() || !email.includes("@") || phone.trim().length < 8) {
                        setErrorMsg("Please fill your full name, valid email, and mobile number.");
                        return;
                      }
                      setErrorMsg(null);
                      setStep(2);
                    }}
                    className="bg-gold text-obsidian px-8 py-3.5 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light"
                  >
                    Continue to Delivery Address
                  </button>
                </div>
              )}

              {/* STEP 2 */}
              {step === 2 && (
                <div className="p-6 sm:p-8 bg-onyx border border-gold/20 space-y-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-serif text-3xl flex items-center gap-2">
                      <MapPin className="w-5 h-5 text-gold" />
                      Step 2 — Delivery Address
                    </h2>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-xs text-gold underline"
                    >
                      Edit Details
                    </button>
                  </div>
                  {savedAddresses.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {savedAddresses.map((addr) => (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => {
                            setHouse(addr.house_building || "");
                            setStreet(addr.street || "");
                            setLandmark(addr.landmark || "");
                            setCity(addr.city || "");
                            setStateName(addr.state || "");
                            setPincode(addr.pincode || "");
                          }}
                          className="text-left text-[11px] px-3 py-2 border border-gold/30 bg-charcoal/70 hover:border-gold"
                        >
                          Use: {addr.house_building}, {addr.city} ({addr.pincode})
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <input
                      type="text"
                      placeholder="House / Building / Flat *"
                      value={house}
                      onChange={(e) => setHouse(e.target.value)}
                      className="bg-charcoal border border-white/15 px-4 py-3 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Street / Locality *"
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      className="bg-charcoal border border-white/15 px-4 py-3 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Landmark (optional)"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      className="bg-charcoal border border-white/15 px-4 py-3 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="City *"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="bg-charcoal border border-white/15 px-4 py-3 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="State *"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="bg-charcoal border border-white/15 px-4 py-3 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="6-Digit Pincode *"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      className="bg-charcoal border border-white/15 px-4 py-3 text-sm"
                    />
                    <input
                      type="text"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="bg-charcoal border border-white/15 px-4 py-3 text-sm sm:col-span-2"
                    />
                  </div>
                  <label className="flex items-center gap-3 text-xs text-ivory/80">
                    <input
                      type="checkbox"
                      checked={saveAddress}
                      onChange={(e) => setSaveAddress(e.target.checked)}
                    />
                    Save this address securely for faster future orders
                  </label>
                    <button
                      type="button"
                      onClick={async () => {
                        const phoneDigits = phone.replace(/\D/g, "");
                        if (!fullName.trim() || !email.includes("@") || phoneDigits.length < 10) {
                          setErrorMsg("Please fill your full name, valid email, and a valid 10-digit mobile number.");
                          return;
                        }
                        if (
                          !house.trim() ||
                          !street.trim() ||
                          !city.trim() ||
                          !stateName.trim() ||
                          !/^\d{6}$/.test(pincode.trim())
                        ) {
                          setErrorMsg("Please complete all required address fields including a valid 6-digit Indian pincode.");
                          return;
                        }
                        setErrorMsg(null);
                        setStep(3);
                        await handleCheckShipping();
                      }}
                      className="bg-gold text-obsidian px-8 py-3.5 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light"
                    >
                      Check Serviceability &amp; Continue
                    </button>
                </div>
              )}

              {/* STEP 3 */}
              {step === 3 && (
                <div className="p-6 sm:p-8 bg-onyx border border-gold/20 space-y-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-serif text-3xl flex items-center gap-2">
                      <Truck className="w-5 h-5 text-gold" />
                      Step 3 — Shipping &amp; Courier Eligibility
                    </h2>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="text-xs text-gold underline"
                    >
                      Change Address
                    </button>
                  </div>

                  <p className="text-xs text-muted">
                    Delivering to <span className="text-ivory">{pincode}</span>. Fragrances
                    containing perfumery alcohol are routed exclusively via Shiprocket DG-eligible
                    surface couriers.
                  </p>

                  {checkingPin ? (
                    <p className="text-sm text-gold">Checking Shiprocket pincode serviceability...</p>
                  ) : serviceability && !serviceability.serviceable ? (
                    <div className="p-4 border border-red-500/40 bg-red-950/20 text-sm text-red-200">
                      {serviceability.reason || "This pincode is currently unserviceable."}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {(serviceability?.couriers || []).map((c) => {
                        const isSel = selectedCourier?.courier_company_id === c.courier_company_id;
                        return (
                          <button
                            key={c.courier_company_id}
                            type="button"
                            onClick={() => {
                              setSelectedCourier(c);
                              refreshQuote(paymentMethod, c);
                            }}
                            className={`w-full text-left p-4 border flex items-center justify-between transition-colors ${
                              isSel
                                ? "border-gold bg-gold/10"
                                : "border-white/15 bg-charcoal/50 hover:border-gold/40"
                            }`}
                          >
                            <div>
                              <p className="font-medium text-ivory">{c.courier_name}</p>
                              <p className="text-xs text-muted">
                                Est. delivery: {c.estimated_delivery_days} ({c.etd}) · DG Perfume Approved
                              </p>
                            </div>
                            <span className="text-sm text-gold font-medium">
                              {(quote?.shipping_charge ?? 0) === 0 ? "Complimentary" : `₹${c.rate}`}
                            </span>
                          </button>
                        );
                      })}

                      <div className="text-xs text-ivory/80 pt-2">
                        Cash on Delivery:{" "}
                        <span className={serviceability?.cod_available ? "text-gold" : "text-red-300"}>
                          {serviceability?.cod_available
                            ? "Available for this pincode"
                            : "Unavailable for this pincode (Prepaid only)"}
                        </span>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!serviceability?.serviceable}
                    onClick={async () => {
                      await refreshQuote(paymentMethod, selectedCourier);
                      setStep(4);
                    }}
                    className="bg-gold text-obsidian px-8 py-3.5 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light disabled:opacity-40"
                  >
                    Proceed to Payment
                  </button>
                </div>
              )}

              {/* STEP 4 */}
              {step === 4 && (
                <div className="p-6 sm:p-8 bg-onyx border border-gold/20 space-y-6">
                  <div className="flex items-center justify-between">
                    <h2 className="font-serif text-3xl flex items-center gap-2">
                      <CreditCard className="w-5 h-5 text-gold" />
                      Step 4 — Payment Method
                    </h2>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="text-xs text-gold underline"
                    >
                      Back
                    </button>
                  </div>

                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMethod("razorpay");
                        refreshQuote("razorpay", selectedCourier);
                      }}
                      className={`w-full text-left p-5 border ${
                        paymentMethod === "razorpay"
                          ? "border-gold bg-gold/10"
                          : "border-white/15 bg-charcoal/40"
                      }`}
                    >
                      <p className="font-medium text-ivory">
                        Razorpay Secure Checkout (UPI, Credit/Debit Cards, Net Banking, Wallets)
                      </p>
                      <p className="text-xs text-muted mt-1">
                        Instant confirmation with cryptographic server-side signature verification.
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={!serviceability?.cod_available || quote?.cod_enabled === false}
                      onClick={() => {
                        setPaymentMethod("cod");
                        refreshQuote("cod", selectedCourier);
                      }}
                      className={`w-full text-left p-5 border disabled:opacity-40 ${
                        paymentMethod === "cod"
                          ? "border-gold bg-gold/10"
                          : "border-white/15 bg-charcoal/40"
                      }`}
                    >
                      <p className="font-medium text-ivory">Cash on Delivery (COD)</p>
                      <p className="text-xs text-muted mt-1">
                        {quote?.cod_enabled === false
                          ? `COD is unavailable for orders above ₹${quote?.cod_max_order_amount ?? 10000}.`
                          : `Pay in cash or UPI upon courier handover (+₹${(quote?.configured_cod_fee ?? 49).toFixed(0)} COD handling fee).`}
                      </p>
                    </button>
                  </div>

                  {!pendingOrderData ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handlePlaceOrder}
                      className="w-full bg-gold text-obsidian py-4 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light disabled:opacity-60"
                    >
                      {busy
                        ? "Initializing Secure Order..."
                        : paymentMethod === "cod"
                        ? `Confirm COD Order (₹${(quote?.total_amount ?? 0).toFixed(2)})`
                        : `Pay Securely with Razorpay (₹${(quote?.total_amount ?? 0).toFixed(2)})`}
                    </button>
                  ) : pendingOrderData.razorpay?.mode === "mock" ? (
                    <div className="p-5 bg-charcoal border border-gold/40 space-y-4">
                      <p className="text-xs tracking-luxury uppercase text-gold">
                        Razorpay MOCK Mode Ready — Order{" "}
                        {pendingOrderData.order.order_number}
                      </p>
                      <p className="text-xs text-ivory/80">
                        Razorpay Order ID: {pendingOrderData.razorpay?.order_id}. Choose a test
                        payment method to complete verification:
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {["upi", "card", "netbanking", "wallet"].map((m) => (
                          <button
                            key={m}
                            type="button"
                            disabled={busy}
                            onClick={() => handleMockRazorpayComplete(m)}
                            className="bg-gold text-obsidian py-2.5 text-xs uppercase font-semibold hover:bg-gold-light"
                          >
                            Pay via {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="p-5 bg-charcoal border border-gold/40 space-y-3">
                      <p className="text-xs tracking-luxury uppercase text-gold">
                        Razorpay Checkout Ready — Order {pendingOrderData.order.order_number}
                      </p>
                      <button
                        type="button"
                        onClick={handlePlaceOrder}
                        className="w-full bg-gold text-obsidian py-3 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light"
                      >
                        Open Razorpay Secure Checkout
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 5 */}
              {step === 5 && confirmedOrder && (
                <div className="p-8 bg-onyx border border-gold/40 space-y-6">
                  <div className="flex items-center gap-3 text-gold">
                    <CheckCircle2 className="w-8 h-8" />
                    <div>
                      <p className="text-xs tracking-luxury uppercase">Order Confirmed</p>
                      <h2 className="font-serif text-3xl text-ivory">
                        Thank You, {fullName}
                      </h2>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 bg-charcoal/70 border border-white/10 text-sm">
                    <div>
                      <span className="text-xs text-muted block">Order Number</span>
                      <span className="text-gold font-semibold">{confirmedOrder.order_number}</span>
                    </div>
                    <div>
                      <span className="text-xs text-muted block">Order Status</span>
                      <span>{confirmedOrder.order_status}</span>
                    </div>
                    <div>
                      <span className="text-xs text-muted block">Payment Status</span>
                      <span className="uppercase">{confirmedOrder.payment_status}</span>
                    </div>
                    <div>
                      <span className="text-xs text-muted block">Estimated Delivery</span>
                      <span>{confirmedOrder.estimated_delivery_date || "3-5 business days"}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4">
                    <Link
                      href={`/orders/${confirmedOrder.order_number}`}
                      className="bg-gold text-obsidian px-7 py-3.5 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light inline-flex items-center gap-2"
                    >
                      <PackageCheck className="w-4 h-4" />
                      View Order &amp; Track Shipment
                    </Link>
                    <Link
                      href="/collections"
                      className="border border-gold/40 text-ivory px-7 py-3.5 text-xs tracking-luxury uppercase hover:border-gold"
                    >
                      Continue Exploring
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Order Summary Sidebar */}
            <div className="lg:col-span-4 p-6 bg-onyx border border-gold/25 h-fit space-y-4">
              <h3 className="font-serif text-2xl border-b border-white/10 pb-3">Bag Summary</h3>
              <div className="space-y-3 max-h-60 overflow-y-auto">
                {(cart?.items || []).map((it) => (
                  <div key={it.id} className="flex justify-between text-xs">
                    <span className="text-ivory/85">
                      {it.product_name} ({it.size_label}) × {it.quantity}
                    </span>
                    <span className="text-gold">₹{it.line_total.toFixed(2)}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-2 text-sm border-t border-white/10 pt-4">
                <div className="flex justify-between">
                  <span className="text-muted">Subtotal</span>
                  <span>₹{(quote?.subtotal ?? cart?.subtotal ?? 0).toFixed(2)}</span>
                </div>
                {(quote?.discount_amount ?? 0) > 0 && (
                  <div className="flex justify-between text-gold">
                    <span>Discount</span>
                    <span>−₹{quote.discount_amount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-muted">
                  <span>GST Included (18%)</span>
                  <span>₹{(quote?.tax_amount ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Shipping</span>
                  <span>
                    {(quote?.shipping_charge ?? cart?.estimated_shipping ?? 0) === 0
                      ? "Complimentary"
                      : `₹${(quote?.shipping_charge ?? 79).toFixed(2)}`}
                  </span>
                </div>
                {paymentMethod === "cod" && (
                  <div className="flex justify-between text-xs">
                    <span className="text-muted">COD Fee</span>
                    <span>₹{(quote?.cod_fee ?? 49).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-lg font-medium border-t border-white/10 pt-3 text-gold">
                  <span>Payable Total</span>
                  <span>
                    ₹
                    {(
                      quote?.total_amount ??
                      (cart?.subtotal ?? 0) + (cart?.estimated_shipping ?? 0)
                    ).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
