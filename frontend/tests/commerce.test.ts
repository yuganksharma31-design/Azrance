import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  assessOrderRisk,
  canTransitionOrderStatus,
  isValidEmail,
  isValidIndianPincode,
  isValidPhone,
  sanitizeText,
} from "../src/lib/commerce/validation";
import {
  generateMockRazorpaySignature,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from "../src/lib/commerce/razorpay";
import { filterPerfumeEligibleCouriers } from "../src/lib/commerce/shiprocket";
import { getServerConfig } from "../src/lib/env";

test("validation helpers sanitize and validate Indian checkout fields", () => {
  assert.equal(sanitizeText("  <script>Oud</script>  "), "scriptOud/script");
  assert.equal(isValidEmail("client@azrance.com"), true);
  assert.equal(isValidEmail("bad-email"), false);
  assert.equal(isValidIndianPincode("400095"), true);
  assert.equal(isValidIndianPincode("40009"), false);
  assert.equal(isValidPhone("+91 9820012345"), true);
  assert.equal(isValidPhone("12345"), false);
});

test("order state machine prevents invalid backward/inconsistent transitions", () => {
  assert.equal(canTransitionOrderStatus("Pending Payment", "Confirmed"), true);
  assert.equal(canTransitionOrderStatus("Confirmed", "Processing"), true);
  assert.equal(canTransitionOrderStatus("Delivered", "Cancelled"), false);
  assert.equal(canTransitionOrderStatus("Refunded", "Processing"), false);
  assert.equal(canTransitionOrderStatus("Delivered", "Return Requested"), true);
});

test("order risk assessment flags high-value COD and suspicious pincodes", () => {
  const low = assessOrderRisk({
    paymentMethod: "razorpay",
    totalAmount: 799,
    itemCount: 1,
    pincode: "400095",
    priorCustomerOrdersCount: 1,
  });
  assert.equal(low.level, "low");
  assert.equal(low.flags.length, 0);

  const high = assessOrderRisk({
    paymentMethod: "cod",
    totalAmount: 6500,
    itemCount: 8,
    pincode: "400095",
    priorCustomerOrdersCount: 0,
  });
  assert.equal(high.level, "high");
  assert.ok(high.flags.length >= 2);
});

test("Razorpay checkout and webhook HMAC verification work and reject tampering", () => {
  // Ensure mock fallback mode when no real keys are in process.env during unit test
  const cfg = getServerConfig();
  assert.equal(cfg.razorpay.mode, "mock");

  const orderId = "order_mock_abc123";
  const paymentId = "pay_mock_xyz789";
  const sig = generateMockRazorpaySignature(orderId, paymentId);

  assert.equal(verifyRazorpayCheckoutSignature(orderId, paymentId, sig), true);
  assert.equal(verifyRazorpayCheckoutSignature(orderId, paymentId, "0".repeat(64)), false);

  const rawBody = JSON.stringify({ event: "payment.captured", payload: {} });
  const whSig = crypto
    .createHmac("sha256", cfg.razorpay.webhookSecret)
    .update(rawBody)
    .digest("hex");

  assert.equal(verifyRazorpayWebhookSignature(rawBody, whSig), true);
  assert.equal(verifyRazorpayWebhookSignature(rawBody + " ", whSig), false);
});

test("Shiprocket DG policy filters out pure air express couriers for alcohol perfumes", () => {
  const couriers = [
    { courier_company_id: 101, courier_name: "Delhivery Surface", is_surface: true, rate: 69, cod: 1 },
    { courier_company_id: 103, courier_name: "Air Express Cargo", is_surface: false, rate: 149, cod: 0 },
  ];

  const alcoholSafe = filterPerfumeEligibleCouriers(couriers, true);
  assert.equal(alcoholSafe.length, 1);
  assert.equal(alcoholSafe[0].courier_name, "Delhivery Surface");

  const nonAlcohol = filterPerfumeEligibleCouriers(couriers, false);
  assert.equal(nonAlcohol.length, 2);
});
