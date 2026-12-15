import crypto from "node:crypto";

// Server-only runtime environment configuration for AZRANCE Next.js App Router & Netlify Functions.
// Uses dynamic bracket lookup and focused per-integration getters so secrets are only read at runtime
// and never embedded into client bundles, static pages, or unrelated server chunks.

if (typeof window !== "undefined") {
  throw new Error("serverEnv cannot be imported in client components");
}

function readEnv(name: string): string {
  return (process.env[name] ?? "").trim();
}

function isPlaceholder(val: string): boolean {
  if (!val) return true;
  return /replace|dummy|fake|sample|example|your[_-]|todo|xxxx/i.test(val);
}

let ephemeralMockSecret: string | null = null;
function getEphemeralMockSecret(): string {
  if (!ephemeralMockSecret) {
    ephemeralMockSecret = crypto.randomBytes(24).toString("hex");
  }
  return ephemeralMockSecret;
}

export function getSiteUrl(): string {
  return (readEnv("NEXT_PUBLIC_SITE_URL") || "https://azrance.netlify.app").replace(/\/+$/, "");
}

export function getRazorpayConfig() {
  const integrationEnv = readEnv("INTEGRATION_MODE").toLowerCase();
  const keyId = readEnv("RAZORPAY_KEY_ID");
  const keySecret = readEnv("RAZORPAY_KEY_SECRET");
  const webhookSecret = readEnv("RAZORPAY_WEBHOOK_SECRET");

  const hasRealCredentials =
    !isPlaceholder(keyId) &&
    !isPlaceholder(keySecret) &&
    (keyId.startsWith("rzp_test_") || keyId.startsWith("rzp_live_"));

  const mode: "mock" | "sandbox" | "production" =
    integrationEnv === "mock" || !hasRealCredentials
      ? "mock"
      : keyId.startsWith("rzp_test_")
      ? "sandbox"
      : "production";

  return {
    mode,
    keyId: hasRealCredentials ? keyId : "rzp_test_mock_azrance",
    keySecret: hasRealCredentials ? keySecret : getEphemeralMockSecret(),
    webhookSecret: !isPlaceholder(webhookSecret) ? webhookSecret : getEphemeralMockSecret(),
    hasRealCredentials,
    hasRealWebhookSecret: !isPlaceholder(webhookSecret),
  };
}

export function getShiprocketConfig() {
  const integrationEnv = readEnv("INTEGRATION_MODE").toLowerCase();
  const email = readEnv("SHIPROCKET_EMAIL");
  const password = readEnv("SHIPROCKET_PASSWORD");
  const webhookToken = readEnv("SHIPROCKET_WEBHOOK_TOKEN");
  const hasRealCredentials = !isPlaceholder(email) && !isPlaceholder(password);

  const mode: "mock" | "sandbox" | "production" =
    integrationEnv === "mock" || !hasRealCredentials
      ? "mock"
      : integrationEnv === "production"
      ? "production"
      : "sandbox";

  return {
    mode,
    baseUrl: (readEnv("SHIPROCKET_BASE_URL") || "https://apiv2.shiprocket.in/v1/external").replace(/\/+$/, ""),
    email,
    password,
    pickupLocation: readEnv("SHIPROCKET_PICKUP_LOCATION") || "Primary",
    pickupPincode: readEnv("SHIPROCKET_PICKUP_PINCODE") || "400095",
    webhookToken: !isPlaceholder(webhookToken) ? webhookToken : "",
    allowedDgCouriers: (
      readEnv("ALLOWED_DG_COURIERS") ||
      "Delhivery Surface,Blue Dart Surface,Xpressbees Surface,Shadowfax Surface"
    )
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean),
    hasRealCredentials,
  };
}

export function getEmailConfig() {
  const resendKey = readEnv("RESEND_API_KEY");
  const host = readEnv("EMAIL_HOST");
  const port = Number(readEnv("EMAIL_PORT") || "587") || 587;
  const user = readEnv("EMAIL_USERNAME");
  const pass = readEnv("EMAIL_PASSWORD");
  const configured = !isPlaceholder(resendKey) || (!isPlaceholder(host) && !isPlaceholder(user) && !isPlaceholder(pass));

  return {
    configured,
    provider: !isPlaceholder(resendKey) ? ("resend" as const) : configured ? ("smtp" as const) : ("mock" as const),
    resendApiKey: resendKey,
    fromAddress: readEnv("EMAIL_FROM_ADDRESS") || "orders@azrance.com",
    fromName: readEnv("EMAIL_FROM_NAME") || "AZRANCE",
    port,
  };
}

export function getWhatsappConfig() {
  const accessToken = readEnv("WHATSAPP_ACCESS_TOKEN");
  const phoneNumberId = readEnv("WHATSAPP_PHONE_NUMBER_ID");
  return {
    configured: !isPlaceholder(accessToken) && !isPlaceholder(phoneNumberId),
    accessToken,
    phoneNumberId,
    apiVersion: readEnv("WHATSAPP_API_VERSION") || "v21.0",
    orderTemplate: readEnv("WHATSAPP_ORDER_TEMPLATE") || "azrance_order_confirmation",
    shippingTemplate: readEnv("WHATSAPP_SHIPPING_TEMPLATE") || "azrance_shipping_update",
  };
}

export function getCommerceConfig() {
  return {
    taxRatePercent: Number(readEnv("DEFAULT_TAX_RATE_PERCENT") || "18") || 18,
    freeShippingThreshold: Number(readEnv("DEFAULT_FREE_SHIPPING_THRESHOLD") || "999") || 999,
    flatShippingFee: Number(readEnv("DEFAULT_FLAT_SHIPPING_FEE") || "79") || 79,
    codFee: Number(readEnv("COD_FEE") || "49") || 49,
    codMaxOrderAmount: Number(readEnv("COD_MAX_ORDER_AMOUNT") || "10000") || 10000,
    returnWindowDays: Number(readEnv("RETURN_WINDOW_DAYS") || "5") || 5,
    reservationExpiryMinutes: Number(readEnv("RESERVATION_EXPIRY_MINUTES") || "30") || 30,
  };
}

export function getCronSecret(): string {
  return readEnv("CRON_SECRET");
}
