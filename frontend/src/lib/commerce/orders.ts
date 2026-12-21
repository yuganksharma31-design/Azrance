import "server-only";
import crypto from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getCommerceConfig, getRazorpayConfig, getShiprocketConfig } from "@/lib/env";
import { serializeCart } from "@/lib/commerce/cart";
import {
  confirmDeduction,
  releaseReservation,
  reserveStock,
  restoreStock,
} from "@/lib/commerce/inventory";
import { createRazorpayOrder, createRazorpayRefund } from "@/lib/commerce/razorpay";
import { checkServiceability, createReturnOrder } from "@/lib/commerce/shiprocket";
import { dispatchOrderNotification } from "@/lib/commerce/notifications";
import {
  assessOrderRisk,
  cleanEmail,
  isValidEmail,
  isValidIndianPincode,
  isValidPhone,
  sanitizeText,
} from "@/lib/commerce/validation";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function generateOrderNumber(): string {
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  return `AZR-${stamp}-${crypto.randomInt(10000, 99999)}`;
}

async function getShippingPolicy() {
  const commerce = getCommerceConfig();
  const db = getSupabaseAdmin();
  const { data } = await db
    .from("store_settings")
    .select("value_json")
    .eq("key", "shipping_policy")
    .maybeSingle();

  let parsed: Record<string, unknown> = {};
  if (data?.value_json) {
    try {
      parsed = JSON.parse(data.value_json);
    } catch {
      parsed = {};
    }
  }

  return {
    freeShippingThreshold: Number(parsed.free_shipping_threshold ?? commerce.freeShippingThreshold),
    flatShippingFee: Number(parsed.flat_shipping_fee ?? commerce.flatShippingFee),
    codFee: Number(parsed.cod_fee ?? commerce.codFee),
    codEnabled: parsed.cod_enabled !== undefined ? Boolean(parsed.cod_enabled) : true,
    codMaxOrderAmount: Number(parsed.cod_max_order_amount ?? commerce.codMaxOrderAmount),
  };
}

export async function calculateQuote(params: {
  sessionToken: string;
  pincode?: string;
  paymentMethod?: string;
  courierId?: number;
  couponCode?: string | null;
}) {
  const commerce = getCommerceConfig();
  const db = getSupabaseAdmin();
  const paymentMethod = params.paymentMethod === "cod" ? "cod" : "razorpay";
  const cart = await serializeCart(params.sessionToken);

  if (!cart.items.length) {
    throw new Error("Your cart is empty");
  }

  let subtotal = 0;
  let totalWeightGrams = 0;
  let containsAlcohol = false;

  for (const item of cart.items) {
    if (item.available_stock < item.quantity) {
      throw new Error(`Insufficient stock for ${item.sku} (${item.available_stock} left)`);
    }
    subtotal += item.line_total;
    totalWeightGrams += item.weight_grams * item.quantity;
    if (item.contains_alcohol) containsAlcohol = true;
  }
  subtotal = round2(subtotal);

  // Coupon evaluation
  const activeCode = (params.couponCode ?? cart.coupon_code ?? "").trim().toUpperCase();
  let discount = 0;
  let appliedCoupon: string | null = null;

  if (activeCode) {
    const { data: coupon } = await db
      .from("coupons")
      .select("*")
      .eq("code", activeCode)
      .eq("is_active", true)
      .maybeSingle();

    if (coupon) {
      const now = Date.now();
      const startsOk = !coupon.starts_at || now >= new Date(coupon.starts_at).getTime();
      const expiresOk = !coupon.expires_at || now <= new Date(coupon.expires_at).getTime();
      const limitOk = coupon.usage_limit === null || coupon.times_used < coupon.usage_limit;
      const minOk = subtotal >= Number(coupon.min_order_amount ?? 0);

      if (startsOk && expiresOk && limitOk && minOk) {
        if (coupon.discount_type === "percentage") {
          discount = round2((subtotal * Number(coupon.discount_value)) / 100);
        } else {
          discount = round2(Math.min(subtotal, Number(coupon.discount_value)));
        }
        if (coupon.max_discount_amount !== null && coupon.max_discount_amount !== undefined) {
          discount = round2(Math.min(discount, Number(coupon.max_discount_amount)));
        }
        appliedCoupon = coupon.code;
      }
    }
  }

  const taxableAmount = round2(Math.max(0, subtotal - discount));
  const taxRate = commerce.taxRatePercent;
  const includedTax = round2(taxableAmount - taxableAmount / (1 + taxRate / 100));

  const policy = await getShippingPolicy();
  let shippingCharge =
    policy.freeShippingThreshold <= 0 ||
    policy.flatShippingFee <= 0 ||
    taxableAmount >= policy.freeShippingThreshold
      ? 0
      : policy.flatShippingFee;
  let serviceability: Awaited<ReturnType<typeof checkServiceability>> | null = null;

  if (params.pincode) {
    serviceability = await checkServiceability({
      deliveryPincode: params.pincode,
      weightKg: Math.max(0.25, totalWeightGrams / 1000),
      cod: paymentMethod === "cod",
      containsAlcohol,
    });
    if (serviceability.serviceable && serviceability.couriers.length > 0) {
      const chosen =
        (params.courierId
          ? serviceability.couriers.find((c) => c.courier_company_id === params.courierId)
          : undefined) || serviceability.couriers[0];
      if (
        policy.freeShippingThreshold > 0 &&
        policy.flatShippingFee > 0 &&
        taxableAmount < policy.freeShippingThreshold
      ) {
        shippingCharge = round2(Number(chosen.rate ?? policy.flatShippingFee));
      }
    }
  }

  const codEligibleByAmount = taxableAmount <= policy.codMaxOrderAmount;
  const codFee = paymentMethod === "cod" ? round2(policy.codFee) : 0;
  const totalAmount = round2(taxableAmount + shippingCharge + codFee);

  return {
    currency: "INR",
    subtotal,
    discount_amount: discount,
    coupon_code: appliedCoupon,
    tax_amount: includedTax,
    tax_inclusive: true,
    shipping_charge: shippingCharge,
    cod_fee: codFee,
    configured_cod_fee: policy.codFee,
    cod_enabled: policy.codEnabled && codEligibleByAmount,
    cod_max_order_amount: policy.codMaxOrderAmount,
    total_amount: totalAmount,
    total_weight_grams: totalWeightGrams,
    contains_alcohol: containsAlcohol,
    serviceability,
    cart,
  };
}

export interface CreateOrderInput {
  session_token: string;
  idempotency_key: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  whatsapp_opt_in?: boolean;
  save_address?: boolean;
  shipping_house_building: string;
  shipping_street: string;
  shipping_landmark?: string;
  shipping_city: string;
  shipping_state: string;
  shipping_pincode: string;
  shipping_country?: string;
  payment_method: "razorpay" | "cod";
  selected_courier_id?: number;
  selected_courier_name?: string;
  coupon_code?: string | null;
}

export async function createOrderFromCart(
  payload: CreateOrderInput,
  authenticatedCustomerId?: number | null
) {
  const commerce = getCommerceConfig();
  const rzpCfg = getRazorpayConfig();
  const db = getSupabaseAdmin();

  const idempotencyKey = sanitizeText(payload.idempotency_key, 128);
  if (!idempotencyKey) throw new Error("Missing idempotency_key");

  // 1. Idempotency replay check
  const { data: existingOrder } = await db
    .from("orders")
    .select("*, payments(*)")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (existingOrder) {
    const payments = (existingOrder.payments ?? []) as Array<Record<string, unknown>>;
    return {
      order: existingOrder,
      payment: payments[0] ?? null,
      idempotent_replay: true,
    };
  }

  // 2. Validate contact & address
  const emailClean = cleanEmail(payload.customer_email);
  if (!isValidEmail(emailClean)) {
    throw new Error("Please enter a valid email address");
  }
  if (!isValidPhone(payload.customer_phone || "")) {
    throw new Error("Please enter a valid 10-digit Indian mobile number");
  }
  if (!isValidIndianPincode(payload.shipping_pincode || "")) {
    throw new Error("Please enter a valid 6-digit Indian pincode");
  }
  if (
    !sanitizeText(payload.shipping_house_building) ||
    !sanitizeText(payload.shipping_street) ||
    !sanitizeText(payload.shipping_city) ||
    !sanitizeText(payload.shipping_state)
  ) {
    throw new Error("Please complete all required shipping address fields");
  }

  // 3. Server-side quote + serviceability
  const paymentMethod = payload.payment_method === "cod" ? "cod" : "razorpay";
  const quote = await calculateQuote({
    sessionToken: payload.session_token,
    pincode: payload.shipping_pincode,
    paymentMethod,
    courierId: payload.selected_courier_id,
    couponCode: payload.coupon_code,
  });

  const serv = quote.serviceability;
  if (!serv || !serv.serviceable) {
    throw new Error(serv?.reason || "Delivery pincode is not serviceable");
  }
  if (paymentMethod === "cod") {
    if (!quote.cod_enabled) {
      throw new Error(
        `Cash on Delivery is unavailable for orders above Rs. ${quote.cod_max_order_amount} or currently disabled.`
      );
    }
    if (!serv.cod_available) {
      throw new Error("Cash on Delivery is not available for this pincode");
    }
  }

  const chosenCourier =
    (payload.selected_courier_id
      ? serv.couriers.find((c) => c.courier_company_id === payload.selected_courier_id)
      : undefined) || serv.couriers[0];

  // 4. Upsert customer profile
  let customerId = authenticatedCustomerId ?? null;
  if (!customerId) {
    const { data: existingCust } = await db
      .from("customers")
      .select("id, full_name, phone, whatsapp_opt_in")
      .eq("email", emailClean)
      .maybeSingle();

    if (existingCust) {
      customerId = existingCust.id;
      await db
        .from("customers")
        .update({
          full_name: sanitizeText(payload.customer_name, 180) || existingCust.full_name,
          phone: sanitizeText(payload.customer_phone, 32) || existingCust.phone,
          whatsapp_opt_in: Boolean(payload.whatsapp_opt_in || existingCust.whatsapp_opt_in),
        })
        .eq("id", existingCust.id);
    } else {
      const { data: createdCust } = await db
        .from("customers")
        .insert({
          email: emailClean,
          full_name: sanitizeText(payload.customer_name, 180),
          phone: sanitizeText(payload.customer_phone, 32),
          whatsapp_opt_in: Boolean(payload.whatsapp_opt_in),
        })
        .select("id")
        .single();
      customerId = createdCust?.id ?? null;
    }
  }

  if (payload.save_address && customerId) {
    await db.from("customer_addresses").insert({
      customer_id: customerId,
      full_name: sanitizeText(payload.customer_name, 180),
      phone: sanitizeText(payload.customer_phone, 32),
      house_building: sanitizeText(payload.shipping_house_building, 255),
      street: sanitizeText(payload.shipping_street, 255),
      landmark: sanitizeText(payload.shipping_landmark, 255) || null,
      city: sanitizeText(payload.shipping_city, 120),
      state: sanitizeText(payload.shipping_state, 120),
      pincode: payload.shipping_pincode.trim(),
      country: sanitizeText(payload.shipping_country, 100) || "India",
      is_default: true,
    });
  }

  // Risk assessment
  const { data: priorOrders } = customerId
    ? await db
        .from("orders")
        .select("id, order_status")
        .eq("customer_id", customerId)
    : { data: [] };

  const risk = assessOrderRisk({
    paymentMethod,
    totalAmount: quote.total_amount,
    itemCount: quote.cart.item_count,
    pincode: payload.shipping_pincode.trim(),
    priorCustomerOrdersCount: (priorOrders ?? []).length,
    priorCodFailures: (priorOrders ?? []).filter((o) => o.order_status === "Cancelled").length,
  });

  const orderNumber = generateOrderNumber();
  const isCod = paymentMethod === "cod";
  const reservedUntil = isCod
    ? null
    : new Date(Date.now() + commerce.reservationExpiryMinutes * 60_000).toISOString();

  // 5. Reserve or deduct stock atomically FIRST with rollback support
  const stockActions: Array<{ variantId: number; qty: number }> = [];
  try {
    for (const item of quote.cart.items) {
      if (isCod) {
        await confirmDeduction(item.variant_id, item.quantity, orderNumber, false, "cod_order");
      } else {
        await reserveStock(item.variant_id, item.quantity, orderNumber, "prepaid_checkout");
      }
      stockActions.push({ variantId: item.variant_id, qty: item.quantity });
    }
  } catch (stockErr) {
    // Rollback any partial stock reservations/deductions from earlier items in this loop
    for (const done of stockActions) {
      try {
        if (isCod) {
          await restoreStock(done.variantId, done.qty, orderNumber, "Rollback on partial order failure", "system");
        } else {
          await releaseReservation(done.variantId, done.qty, orderNumber, "rollback");
        }
      } catch {
        // best-effort rollback
      }
    }
    throw stockErr;
  }

  // 6. Insert order + items + payment; rollback stock if order creation or Razorpay fails
  let createdOrder: Record<string, unknown> | null = null;
  try {
    const orderPayload: Record<string, unknown> = {
      order_number: orderNumber,
      idempotency_key: idempotencyKey,
      customer_id: customerId,
      customer_name: sanitizeText(payload.customer_name, 180),
      customer_email: emailClean,
      customer_phone: sanitizeText(payload.customer_phone, 32),
      whatsapp_opt_in: Boolean(payload.whatsapp_opt_in),
      shipping_house_building: sanitizeText(payload.shipping_house_building, 255),
      shipping_street: sanitizeText(payload.shipping_street, 255),
      shipping_landmark: sanitizeText(payload.shipping_landmark, 255) || null,
      shipping_city: sanitizeText(payload.shipping_city, 120),
      shipping_state: sanitizeText(payload.shipping_state, 120),
      shipping_pincode: payload.shipping_pincode.trim(),
      shipping_country: sanitizeText(payload.shipping_country, 100) || "India",
      currency: "INR",
      subtotal: quote.subtotal,
      discount_amount: quote.discount_amount,
      coupon_code: quote.coupon_code,
      tax_amount: quote.tax_amount,
      shipping_charge: quote.shipping_charge,
      cod_fee: quote.cod_fee,
      total_amount: quote.total_amount,
      payment_method: paymentMethod,
      order_status: isCod ? "Confirmed" : "Pending Payment",
      payment_status: isCod ? "cod_pending" : "pending",
      shipping_status: "not_created",
      refund_status: "none",
      selected_courier_id: chosenCourier?.courier_company_id ?? payload.selected_courier_id ?? null,
      selected_courier_name: chosenCourier?.courier_name ?? payload.selected_courier_name ?? null,
      estimated_delivery_date: chosenCourier?.etd ?? null,
      stock_reserved: !isCod,
      stock_deducted: isCod,
    };

    // Include extended columns if present; retry without them if migration 001 wasn't applied yet
    const extendedOrderPayload = {
      ...orderPayload,
      reserved_until: reservedUntil,
      risk_level: risk.level,
      risk_flags_json: risk.flags.length ? JSON.stringify(risk.flags) : null,
    };

    let orderRes = await db.from("orders").insert(extendedOrderPayload).select("*").single();
    if (orderRes.error && /column .* does not exist/i.test(orderRes.error.message)) {
      orderRes = await db.from("orders").insert(orderPayload).select("*").single();
    }
    if (!orderRes.data) {
      throw new Error(`Order insert failed: ${orderRes.error?.message}`);
    }
    const orderRow = orderRes.data as Record<string, unknown>;
    createdOrder = orderRow;
    const orderId = Number(orderRow.id);

    const orderItemsPayload = quote.cart.items.map((it) => ({
      order_id: orderId,
      product_id: it.product_id,
      variant_id: it.variant_id,
      product_name: it.product_name,
      variant_label: it.size_label,
      sku: it.sku,
      image_url: it.image_url,
      unit_price: it.unit_price,
      quantity: it.quantity,
      line_total: it.line_total,
      is_returnable: it.is_returnable,
    }));
    const { error: itemsErr } = await db.from("order_items").insert(orderItemsPayload);
    if (itemsErr) throw new Error(`Order items insert failed: ${itemsErr.message}`);

    // Increment coupon usage
    if (quote.coupon_code) {
      const { error: rpcErr } = await db.rpc("azrance_increment_coupon_usage", {
        p_code: quote.coupon_code,
      });
      if (rpcErr) {
        const { data: coup } = await db
          .from("coupons")
          .select("id, times_used")
          .eq("code", quote.coupon_code)
          .maybeSingle();
        if (coup) {
          await db
            .from("coupons")
            .update({ times_used: Number(coup.times_used) + 1 })
            .eq("id", coup.id);
        }
      }
    }

    let createdPayment: Record<string, unknown> | null = null;
    if (isCod) {
      const { data: payRow, error: payErr } = await db
        .from("payments")
        .insert({
          order_id: orderId,
          provider: "cod",
          mode: rzpCfg.mode,
          idempotency_key: `pay_${idempotencyKey}`,
          amount: quote.total_amount,
          currency: "INR",
          method: "cod",
          status: "cod_pending",
        })
        .select("*")
        .single();
      if (payErr) throw new Error(payErr.message);
      createdPayment = payRow;

      await db.from("cod_reconciliations").insert({
        order_id: orderId,
        cod_amount: quote.total_amount,
        collection_status: "pending_collection",
      });

      await db.from("order_status_history").insert({
        order_id: orderId,
        order_status: "Confirmed",
        payment_status: "cod_pending",
        shipping_status: "not_created",
        note: "COD order confirmed and inventory deducted.",
        actor: "customer",
      });

      // Clear cart on confirmed COD order
      await db.from("cart_items").delete().eq("cart_id", quote.cart.id);
      await db.from("carts").update({ coupon_code: null }).eq("id", quote.cart.id);

      await dispatchOrderNotification(
        {
          id: orderId,
          order_number: orderNumber,
          customer_email: emailClean,
          customer_phone: payload.customer_phone,
          customer_name: payload.customer_name,
          whatsapp_opt_in: payload.whatsapp_opt_in,
          total_amount: quote.total_amount,
          selected_courier_name: orderRow.selected_courier_name as string | null,
          order_status: "Confirmed",
        },
        "order_confirmation"
      );
    } else {
      const rzpOrder = await createRazorpayOrder({
        amountInr: quote.total_amount,
        receipt: orderNumber,
        notes: { order_number: orderNumber, customer_email: emailClean },
      });

      const { data: payRow, error: payErr } = await db
        .from("payments")
        .insert({
          order_id: orderId,
          provider: "razorpay",
          mode: rzpOrder.mode || rzpCfg.mode,
          idempotency_key: `pay_${idempotencyKey}`,
          razorpay_order_id: rzpOrder.id,
          amount: quote.total_amount,
          currency: "INR",
          status: "created",
          raw_response_json: JSON.stringify(rzpOrder),
        })
        .select("*")
        .single();
      if (payErr) throw new Error(payErr.message);
      createdPayment = payRow;

      await db.from("order_status_history").insert({
        order_id: orderId,
        order_status: "Pending Payment",
        payment_status: "pending",
        shipping_status: "not_created",
        note: `Razorpay order ${rzpOrder.id} initialized; stock reserved.`,
        actor: "system",
      });
    }

    return {
      order: createdOrder,
      payment: createdPayment,
      idempotent_replay: false,
    };
  } catch (err) {
    // Rollback inventory & delete incomplete order if Razorpay/DB insert failed
    for (const done of stockActions) {
      try {
        if (isCod) {
          await restoreStock(done.variantId, done.qty, orderNumber, "Order creation rollback", "system");
        } else {
          await releaseReservation(done.variantId, done.qty, orderNumber, "order_creation_rollback");
        }
      } catch {
        // ignore
      }
    }
    if (createdOrder?.id) {
      await db.from("orders").delete().eq("id", Number(createdOrder.id));
    }
    throw err;
  }
}

export async function markPaymentAuthorized(params: {
  orderId: number;
  paymentId: number;
  razorpayPaymentId: string;
  razorpaySignature?: string | null;
  method?: string | null;
  actor?: string;
}) {
  const db = getSupabaseAdmin();
  const { data: order } = await db
    .from("orders")
    .select("*")
    .eq("id", params.orderId)
    .single();
  if (!order || order.payment_status === "captured") return order;

  await db
    .from("payments")
    .update({
      razorpay_payment_id: params.razorpayPaymentId,
      ...(params.razorpaySignature ? { razorpay_signature: params.razorpaySignature } : {}),
      ...(params.method ? { method: params.method } : {}),
      status: "authorized",
    })
    .eq("id", params.paymentId);

  const nextOrderStatus = ["Pending Payment", "Payment Failed"].includes(order.order_status)
    ? "Authorized"
    : order.order_status;

  const { data: updatedOrder } = await db
    .from("orders")
    .update({
      payment_status: "authorized",
      order_status: nextOrderStatus,
    })
    .eq("id", order.id)
    .select("*")
    .single();

  await db.from("order_status_history").insert({
    order_id: order.id,
    order_status: nextOrderStatus,
    payment_status: "authorized",
    shipping_status: order.shipping_status,
    note: `Razorpay payment ${params.razorpayPaymentId} authorized; awaiting capture confirmation.`,
    actor: params.actor ?? "razorpay_authorized",
  });

  return updatedOrder;
}

export async function confirmPrepaidOrder(params: {
  orderId: number;
  paymentId: number;
  razorpayPaymentId: string;
  razorpaySignature?: string | null;
  method?: string | null;
  actor?: string;
}) {
  const db = getSupabaseAdmin();
  const { data: order } = await db
    .from("orders")
    .select("*, order_items(*)")
    .eq("id", params.orderId)
    .single();

  if (!order) throw new Error("Order not found");
  if (order.payment_status === "captured" && order.stock_deducted) {
    return order;
  }

  await db
    .from("payments")
    .update({
      razorpay_payment_id: params.razorpayPaymentId,
      ...(params.razorpaySignature ? { razorpay_signature: params.razorpaySignature } : {}),
      ...(params.method ? { method: params.method } : {}),
      status: "captured",
      verified_at: new Date().toISOString(),
    })
    .eq("id", params.paymentId);

  const nextStatus = ["Pending Payment", "Payment Failed", "Authorized"].includes(order.order_status)
    ? "Confirmed"
    : order.order_status;

  if (!order.stock_deducted) {
    const items = (order.order_items ?? []) as Array<{ variant_id: number | null; quantity: number }>;
    for (const item of items) {
      if (item.variant_id) {
        await confirmDeduction(
          item.variant_id,
          item.quantity,
          order.order_number,
          Boolean(order.stock_reserved),
          params.actor ?? "razorpay_verify"
        );
      }
    }
  }

  const { data: updatedOrder } = await db
    .from("orders")
    .update({
      payment_status: "captured",
      order_status: nextStatus,
      stock_reserved: false,
      stock_deducted: true,
    })
    .eq("id", order.id)
    .select("*")
    .single();

  await db.from("order_status_history").insert({
    order_id: order.id,
    order_status: nextStatus,
    payment_status: "captured",
    shipping_status: order.shipping_status,
    note: `Razorpay payment ${params.razorpayPaymentId} verified & captured.`,
    actor: params.actor ?? "razorpay_verify",
  });

  // Clear customer's active cart items
  if (order.customer_id) {
    const { data: carts } = await db
      .from("carts")
      .select("id")
      .eq("customer_id", order.customer_id);
    for (const c of carts ?? []) {
      await db.from("cart_items").delete().eq("cart_id", c.id);
      await db.from("carts").update({ coupon_code: null }).eq("id", c.id);
    }
  }

  await dispatchOrderNotification(order, "payment_success");
  await dispatchOrderNotification(order, "order_confirmation");

  return updatedOrder ?? order;
}

export async function cancelOrder(params: {
  orderId: number;
  reason: string;
  actor?: string;
}) {
  const db = getSupabaseAdmin();
  const { data: order } = await db
    .from("orders")
    .select("*, order_items(*)")
    .eq("id", params.orderId)
    .single();

  if (!order) throw new Error("Order not found");
  if (order.order_status === "Cancelled") return order;
  if (["Delivered", "Returned", "Refunded"].includes(order.order_status)) {
    throw new Error("Delivered, returned, or refunded orders cannot be cancelled; use returns flow.");
  }

  const items = (order.order_items ?? []) as Array<{ variant_id: number | null; quantity: number }>;
  if (order.stock_deducted) {
    for (const item of items) {
      if (item.variant_id) {
        await restoreStock(
          item.variant_id,
          item.quantity,
          order.order_number,
          `Order cancelled: ${params.reason}`,
          params.actor ?? "admin"
        );
      }
    }
  } else if (order.stock_reserved) {
    for (const item of items) {
      if (item.variant_id) {
        await releaseReservation(
          item.variant_id,
          item.quantity,
          order.order_number,
          params.actor ?? "admin"
        );
      }
    }
  }

  const nextPayStatus = ["pending", "created", "failed"].includes(order.payment_status)
    ? "cancelled"
    : order.payment_status;

  const { data: updated } = await db
    .from("orders")
    .update({
      order_status: "Cancelled",
      payment_status: nextPayStatus,
      stock_reserved: false,
      stock_deducted: false,
    })
    .eq("id", order.id)
    .select("*")
    .single();

  if (nextPayStatus === "cancelled") {
    await db
      .from("payments")
      .update({ status: "cancelled" })
      .eq("order_id", order.id)
      .in("status", ["created", "pending", "attempted", "failed"]);
  }

  await db.from("order_status_history").insert({
    order_id: order.id,
    order_status: "Cancelled",
    payment_status: nextPayStatus,
    shipping_status: order.shipping_status,
    note: params.reason,
    actor: params.actor ?? "admin",
  });

  await dispatchOrderNotification(order, "cancelled");
  return updated ?? order;
}

export async function initiateReturn(params: {
  orderNumber: string;
  email: string;
  reason: string;
  items: Array<{ order_item_id: number; quantity: number }>;
}) {
  const commerce = getCommerceConfig();
  const db = getSupabaseAdmin();

  const { data: order } = await db
    .from("orders")
    .select("*, order_items(*)")
    .eq("order_number", params.orderNumber)
    .maybeSingle();

  if (!order) throw new Error("Order not found");
  if (order.customer_email.toLowerCase() !== cleanEmail(params.email)) {
    throw new Error("Email does not match order");
  }
  if (order.order_status !== "Delivered") {
    throw new Error("Returns can only be requested after the order has been delivered.");
  }

  const deliveryRef = new Date(order.delivered_at || order.updated_at || order.created_at).getTime();
  const windowMs = commerce.returnWindowDays * 86400_000;
  if (Date.now() > deliveryRef + windowMs) {
    throw new Error(`The ${commerce.returnWindowDays}-day return window has expired.`);
  }

  const orderItems = (order.order_items ?? []) as Array<Record<string, unknown>>;
  const itemMap = new Map(orderItems.map((it) => [Number(it.id), it]));

  for (const reqItem of params.items) {
    const it = itemMap.get(Number(reqItem.order_item_id));
    if (!it) {
      throw new Error(`Order item ${reqItem.order_item_id} does not belong to order ${order.order_number}.`);
    }
    const label = String(it.variant_label || "").toLowerCase();
    if (!it.is_returnable || label.includes("8 ml") || label.includes("8ml")) {
      throw new Error(
        `${it.product_name} (${it.variant_label}) is non-returnable per AZRANCE Return Policy (paid testers & non-returnable items).`
      );
    }
  }

  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const rmaNumber = `RMA-${stamp}-${crypto.randomInt(1000, 9999)}`;

  const { data: ret, error } = await db
    .from("returns")
    .insert({
      rma_number: rmaNumber,
      order_id: order.id,
      customer_id: order.customer_id,
      reason: sanitizeText(params.reason, 1000),
      items_json: JSON.stringify(params.items),
      status: "Requested",
      inspection_status: "pending",
      eligibility_verified: true,
    })
    .select("*")
    .single();

  if (error || !ret) throw new Error(`Could not create return: ${error?.message}`);

  await db.from("orders").update({ order_status: "Return Requested" }).eq("id", order.id);
  await db.from("order_status_history").insert({
    order_id: order.id,
    order_status: "Return Requested",
    payment_status: order.payment_status,
    shipping_status: order.shipping_status,
    note: `Return ${rmaNumber} requested: ${sanitizeText(params.reason, 500)}`,
    actor: "customer",
  });

  await dispatchOrderNotification(order, "return_requested", { rma_number: rmaNumber });
  return ret;
}

export async function approveReturnAndScheduleReversePickup(returnId: number, actor: string) {
  const srCfg = getShiprocketConfig();
  const db = getSupabaseAdmin();

  const { data: ret } = await db.from("returns").select("*").eq("id", returnId).maybeSingle();
  if (!ret) throw new Error("Return request not found");

  const { data: order } = await db.from("orders").select("*").eq("id", ret.order_id).single();
  if (!order) throw new Error("Order not found");

  const srRes = await createReturnOrder({
    order_id: `${order.order_number}-RET-${ret.id}`,
    order_date: new Date().toISOString().slice(0, 10),
    pickup_customer_name: order.customer_name,
    pickup_address: `${order.shipping_house_building}, ${order.shipping_street}`,
    pickup_city: order.shipping_city,
    pickup_state: order.shipping_state,
    pickup_pincode: order.shipping_pincode,
    pickup_email: order.customer_email,
    pickup_phone: order.customer_phone,
    shipping_customer_name: "AZRANCE Returns Desk",
    shipping_address: "Malad West, Mumbai",
    shipping_city: "Mumbai",
    shipping_state: "Maharashtra",
    shipping_pincode: srCfg.pickupPincode,
    shipping_country: "India",
    sub_total: Number(order.subtotal),
  });

  const { data: revShip, error: shipErr } = await db
    .from("shipments")
    .insert({
      order_id: order.id,
      provider: "shiprocket",
      mode: String(srRes.mode || srCfg.mode),
      shipment_type: "reverse",
      shiprocket_order_id: String(srRes.order_id),
      shiprocket_shipment_id: String(srRes.shipment_id),
      status: "Reverse Pickup Scheduled",
      pickup_status: "scheduled",
      raw_response_json: JSON.stringify(srRes),
    })
    .select("*")
    .single();
  if (shipErr || !revShip) throw new Error(`Reverse shipment insert failed: ${shipErr?.message}`);

  const { data: updatedRet } = await db
    .from("returns")
    .update({
      status: "Reverse Pickup Scheduled",
      reverse_shipment_id: revShip.id,
    })
    .eq("id", ret.id)
    .select("*")
    .single();

  await db
    .from("orders")
    .update({ shipping_status: "return_pickup_scheduled" })
    .eq("id", order.id);

  await db.from("order_status_history").insert({
    order_id: order.id,
    order_status: order.order_status,
    payment_status: order.payment_status,
    shipping_status: "return_pickup_scheduled",
    note: `Return ${ret.rma_number} approved; reverse pickup scheduled (${revShip.shiprocket_shipment_id}).`,
    actor,
  });

  await dispatchOrderNotification(order, "return_approved", { rma_number: ret.rma_number });
  return updatedRet;
}

export async function processOrderRefund(params: {
  orderId: number;
  amountInr: number;
  reason: string;
  actor: string;
  returnId?: number;
  restockItems?: boolean;
}) {
  const db = getSupabaseAdmin();
  const { data: order } = await db
    .from("orders")
    .select("*, order_items(*)")
    .eq("id", params.orderId)
    .single();

  if (!order) throw new Error("Order not found");

  const { data: existingRefunds } = await db
    .from("refunds")
    .select("amount, status")
    .eq("order_id", order.id);

  const alreadyRefunded = (existingRefunds ?? [])
    .filter((r) => r.status !== "failed")
    .reduce((acc, r) => acc + Number(r.amount || 0), 0);

  const remainingRefundable = round2(Number(order.total_amount) - alreadyRefunded);
  if (params.amountInr <= 0 || params.amountInr > remainingRefundable + 0.01) {
    throw new Error(`Invalid refund amount (max refundable: Rs. ${remainingRefundable})`);
  }

  const { data: capturedPayment } = await db
    .from("payments")
    .select("*")
    .eq("order_id", order.id)
    .eq("provider", "razorpay")
    .eq("status", "captured")
    .maybeSingle();

  const isFull = round2(alreadyRefunded + params.amountInr) >= round2(Number(order.total_amount));
  const refundType = isFull ? "full" : "partial";
  let rzpRefundId: string;
  let rawResp: string;
  let status = "processed";

  if (capturedPayment?.razorpay_payment_id) {
    const resp = await createRazorpayRefund({
      razorpayPaymentId: capturedPayment.razorpay_payment_id,
      amountInr: params.amountInr,
      notes: { order_number: order.order_number, reason: params.reason },
    });
    rzpRefundId = String(resp.id);
    rawResp = JSON.stringify(resp);
    status = String(resp.status || "processed");
  } else if (order.payment_method === "cod") {
    rzpRefundId = `cod_payout_${crypto.randomBytes(6).toString("hex")}`;
    rawResp = JSON.stringify({ method: "manual_cod_bank_payout", note: params.reason });
  } else {
    throw new Error("No captured prepaid payment or eligible COD order found for refund");
  }

  const { data: refund, error: refErr } = await db
    .from("refunds")
    .insert({
      order_id: order.id,
      payment_id: capturedPayment?.id ?? null,
      return_id: params.returnId ?? null,
      razorpay_refund_id: rzpRefundId,
      amount: params.amountInr,
      refund_type: refundType,
      status,
      reason: sanitizeText(params.reason, 500),
      raw_response_json: rawResp,
    })
    .select("*")
    .single();

  if (refErr || !refund) throw new Error(`Refund record failed: ${refErr?.message}`);

  const nextPayStatus = isFull ? "refunded" : "partially_refunded";
  const nextOrderStatus = params.returnId
    ? "Returned"
    : isFull
    ? "Refunded"
    : order.order_status;

  await db
    .from("orders")
    .update({
      refund_status: nextPayStatus,
      payment_status: nextPayStatus,
      order_status: nextOrderStatus,
      ...(params.returnId ? { shipping_status: "returned" } : {}),
    })
    .eq("id", order.id);

  if (params.returnId) {
    await db
      .from("returns")
      .update({ status: "Refunded", inspection_status: "passed" })
      .eq("id", params.returnId);
  }

  if (params.restockItems) {
    const items = (order.order_items ?? []) as Array<{ variant_id: number | null; quantity: number }>;
    for (const item of items) {
      if (item.variant_id) {
        await restoreStock(
          item.variant_id,
          item.quantity,
          order.order_number,
          `Returned & inspected (${params.reason})`,
          params.actor
        );
      }
    }
  }

  await db.from("order_status_history").insert({
    order_id: order.id,
    order_status: nextOrderStatus,
    payment_status: nextPayStatus,
    shipping_status: params.returnId ? "returned" : order.shipping_status,
    note: `${refundType === "full" ? "Full" : "Partial"} refund of Rs. ${params.amountInr} processed (${rzpRefundId}).`,
    actor: params.actor,
  });

  await dispatchOrderNotification(order, "refund_completed", {
    refund_amount: String(params.amountInr),
  });

  return refund;
}
