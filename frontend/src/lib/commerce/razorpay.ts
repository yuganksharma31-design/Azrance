import "server-only";
import crypto from "node:crypto";
import { getRazorpayConfig } from "../env";

const RAZORPAY_BASE = "https://api.razorpay.com/v1";

function safeCompareHex(expectedHex: string, actualHex: string): boolean {
  if (!expectedHex || !actualHex) return false;
  const a = Buffer.from(expectedHex, "utf8");
  const b = Buffer.from(actualHex, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function basicAuthHeader(keyId: string, keySecret: string): string {
  return "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
}

export function getRazorpayMode() {
  return getRazorpayConfig().mode;
}

export async function createRazorpayOrder(params: {
  amountInr: number;
  receipt: string;
  notes?: Record<string, string>;
}) {
  const razorpay = getRazorpayConfig();
  const amountPaise = Math.round(params.amountInr * 100);

  if (razorpay.mode === "mock") {
    return {
      id: `order_mock_${crypto.randomBytes(6).toString("hex")}`,
      entity: "order",
      amount: amountPaise,
      amount_paid: 0,
      amount_due: amountPaise,
      currency: "INR",
      receipt: params.receipt.slice(0, 40),
      status: "created",
      notes: params.notes ?? {},
      mode: "mock" as const,
    };
  }

  const res = await fetch(`${RAZORPAY_BASE}/orders`, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(razorpay.keyId, razorpay.keySecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: params.receipt.slice(0, 40),
      notes: params.notes ?? {},
      payment_capture: 1,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Razorpay create order failed (${res.status}): ${errText}`);
  }
  const data = await res.json();
  return { ...data, mode: razorpay.mode };
}

export function verifyRazorpayCheckoutSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  razorpaySignature: string
): boolean {
  const razorpay = getRazorpayConfig();
  const expected = crypto
    .createHmac("sha256", razorpay.keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");
  return safeCompareHex(expected, razorpaySignature);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string | Buffer,
  signature: string
): boolean {
  if (!signature) return false;
  const razorpay = getRazorpayConfig();
  const expected = crypto
    .createHmac("sha256", razorpay.webhookSecret)
    .update(rawBody)
    .digest("hex");
  return safeCompareHex(expected, signature);
}

export async function fetchRazorpayPayment(razorpayPaymentId: string) {
  const razorpay = getRazorpayConfig();
  if (razorpay.mode === "mock" || razorpayPaymentId.startsWith("pay_mock_")) {
    return {
      id: razorpayPaymentId,
      entity: "payment",
      status: "captured",
      captured: true,
      method: "upi",
      mode: "mock",
    };
  }

  const res = await fetch(`${RAZORPAY_BASE}/payments/${encodeURIComponent(razorpayPaymentId)}`, {
    headers: {
      Authorization: basicAuthHeader(razorpay.keyId, razorpay.keySecret),
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Razorpay fetch payment failed (${res.status}): ${errText}`);
  }
  return res.json();
}

export async function captureRazorpayPayment(razorpayPaymentId: string, amountInr: number) {
  const razorpay = getRazorpayConfig();
  const amountPaise = Math.round(amountInr * 100);

  if (razorpay.mode === "mock" || razorpayPaymentId.startsWith("pay_mock_")) {
    return {
      id: razorpayPaymentId,
      entity: "payment",
      amount: amountPaise,
      currency: "INR",
      status: "captured",
      captured: true,
      mode: "mock",
    };
  }

  const res = await fetch(`${RAZORPAY_BASE}/payments/${encodeURIComponent(razorpayPaymentId)}/capture`, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(razorpay.keyId, razorpay.keySecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ amount: amountPaise, currency: "INR" }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Razorpay capture failed (${res.status}): ${errText}`);
  }
  return res.json();
}

export async function createRazorpayRefund(params: {
  razorpayPaymentId: string;
  amountInr: number;
  notes?: Record<string, string>;
}) {
  const razorpay = getRazorpayConfig();
  const amountPaise = Math.round(params.amountInr * 100);

  if (razorpay.mode === "mock" || params.razorpayPaymentId.startsWith("pay_mock_")) {
    return {
      id: `rfnd_mock_${crypto.randomBytes(6).toString("hex")}`,
      entity: "refund",
      amount: amountPaise,
      currency: "INR",
      payment_id: params.razorpayPaymentId,
      status: "processed",
      notes: params.notes ?? {},
      mode: "mock",
    };
  }

  const res = await fetch(`${RAZORPAY_BASE}/payments/${encodeURIComponent(params.razorpayPaymentId)}/refund`, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(razorpay.keyId, razorpay.keySecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ amount: amountPaise, notes: params.notes ?? {} }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Razorpay refund failed (${res.status}): ${errText}`);
  }
  const data = await res.json();
  return { ...data, mode: razorpay.mode };
}

export function generateMockRazorpaySignature(
  razorpayOrderId: string,
  razorpayPaymentId: string
): string {
  const razorpay = getRazorpayConfig();
  if (razorpay.mode !== "mock") {
    throw new Error("Mock signature generation is forbidden outside mock mode");
  }
  return crypto
    .createHmac("sha256", razorpay.keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");
}
