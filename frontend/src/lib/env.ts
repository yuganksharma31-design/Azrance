// Server-only environment configuration for AZRANCE Next.js App Router & Netlify Functions.
// Never import this module from a "use client" component.

if (typeof window !== "undefined") {
  throw new Error("serverEnv cannot be imported in client components");
}

function isPlaceholder(val: string | undefined): boolean {
  if (!val) return true;
  const v = val.trim();
  if (!v) return true;
  return /replace|dummy|fake|sample|example|your[_-]|todo|xxxx/i.test(v);
}

function clean(val: string | undefined, fallback = ""): string {
  return (val ?? fallback).trim();
}

export function getServerConfig() {
  const integrationEnv = clean(process.env.INTEGRATION_MODE, "").toLowerCase();

  const rzpKeyId = clean(process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID);
  const rzpSecret = clean(process.env.RAZORPAY_KEY_SECRET);
  const rzpWebhookSecret = clean(process.env.RAZORPAY_WEBHOOK_SECRET);
  const hasRealRazorpay =
    !isPlaceholder(rzpKeyId) &&
    !isPlaceholder(rzpSecret) &&
    (rzpKeyId.startsWith("rzp_test_") || rzpKeyId.startsWith("rzp_live_"));

  const razorpayMode: "mock" | "sandbox" | "production" =
    integrationEnv === "mock" || !hasRealRazorpay
      ? "mock"
      : rzpKeyId.startsWith("rzp_test_")
      ? "sandbox"
      : "production";

  const srEmail = clean(process.env.SHIPROCKET_EMAIL);
  const srPassword = clean(process.env.SHIPROCKET_PASSWORD);
  const srWebhookToken = clean(process.env.SHIPROCKET_WEBHOOK_TOKEN);
  const hasRealShiprocket = !isPlaceholder(srEmail) && !isPlaceholder(srPassword);

  const shiprocketMode: "mock" | "sandbox" | "production" =
    integrationEnv === "mock" || !hasRealShiprocket
      ? "mock"
      : integrationEnv === "production"
      ? "production"
      : "sandbox";

  const emailHost = clean(process.env.EMAIL_HOST);
  const emailPort = Number(clean(process.env.EMAIL_PORT, "587")) || 587;
  const emailUser = clean(process.env.EMAIL_USERNAME);
  const emailPass = clean(process.env.EMAIL_PASSWORD);
  const resendKey = clean(process.env.RESEND_API_KEY);
  const hasRealEmail =
    (!isPlaceholder(resendKey)) ||
    (!isPlaceholder(emailHost) && !isPlaceholder(emailUser) && !isPlaceholder(emailPass));

  const waToken = clean(process.env.WHATSAPP_ACCESS_TOKEN);
  const waPhoneId = clean(process.env.WHATSAPP_PHONE_NUMBER_ID);
  const hasRealWhatsapp = !isPlaceholder(waToken) && !isPlaceholder(waPhoneId);

  return {
    appName: clean(process.env.APP_NAME, "AZRANCE"),
    siteUrl: clean(process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL, "https://azrance.netlify.app").replace(/\/+$/, ""),
    supabaseUrl: clean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    supabaseServiceKey: clean(process.env.SUPABASE_SERVICE_ROLE_KEY),

    razorpay: {
      mode: razorpayMode,
      keyId: hasRealRazorpay ? rzpKeyId : "rzp_test_mock_azrance",
      keySecret: hasRealRazorpay ? rzpSecret : "mock_razorpay_secret_for_testing",
      webhookSecret: !isPlaceholder(rzpWebhookSecret) ? rzpWebhookSecret : "mock_razorpay_webhook_secret",
      hasRealCredentials: hasRealRazorpay,
      hasRealWebhookSecret: !isPlaceholder(rzpWebhookSecret),
    },

    shiprocket: {
      mode: shiprocketMode,
      baseUrl: clean(process.env.SHIPROCKET_BASE_URL, "https://apiv2.shiprocket.in/v1/external").replace(/\/+$/, ""),
      email: srEmail,
      password: srPassword,
      pickupLocation: clean(process.env.SHIPROCKET_PICKUP_LOCATION, "Primary"),
      pickupPincode: clean(process.env.SHIPROCKET_PICKUP_PINCODE, "400095"),
      webhookToken: !isPlaceholder(srWebhookToken) ? srWebhookToken : "",
      allowedDgCouriers: clean(
        process.env.ALLOWED_DG_COURIERS,
        "Delhivery Surface,Blue Dart Surface,Xpressbees Surface,Shadowfax Surface"
      )
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
      hasRealCredentials: hasRealShiprocket,
    },

    email: {
      configured: hasRealEmail,
      provider: !isPlaceholder(resendKey) ? ("resend" as const) : hasRealEmail ? ("smtp" as const) : ("mock" as const),
      resendApiKey: resendKey,
      host: emailHost,
      port: emailPort,
      user: emailUser,
      pass: emailPass,
      fromAddress: clean(process.env.EMAIL_FROM_ADDRESS, "orders@azrance.com"),
      fromName: clean(process.env.EMAIL_FROM_NAME, "AZRANCE — Taha'if of Love"),
      useTls: clean(process.env.EMAIL_USE_TLS, "true").toLowerCase() !== "false",
    },

    whatsapp: {
      configured: hasRealWhatsapp,
      accessToken: waToken,
      phoneNumberId: waPhoneId,
      apiVersion: clean(process.env.WHATSAPP_API_VERSION, "v21.0"),
      orderTemplate: clean(process.env.WHATSAPP_ORDER_TEMPLATE, "azrance_order_confirmation"),
      shippingTemplate: clean(process.env.WHATSAPP_SHIPPING_TEMPLATE, "azrance_shipping_update"),
    },

    commerce: {
      taxRatePercent: Number(clean(process.env.DEFAULT_TAX_RATE_PERCENT, "18")) || 18,
      freeShippingThreshold: Number(clean(process.env.DEFAULT_FREE_SHIPPING_THRESHOLD, "999")) || 999,
      flatShippingFee: Number(clean(process.env.DEFAULT_FLAT_SHIPPING_FEE, "79")) || 79,
      codFee: Number(clean(process.env.COD_FEE, "49")) || 49,
      codMaxOrderAmount: Number(clean(process.env.COD_MAX_ORDER_AMOUNT, "10000")) || 10000,
      returnWindowDays: Number(clean(process.env.RETURN_WINDOW_DAYS, "5")) || 5,
      reservationExpiryMinutes: Number(clean(process.env.RESERVATION_EXPIRY_MINUTES, "30")) || 30,
    },

    cronSecret: clean(process.env.CRON_SECRET),
    bootstrapAdminEmail: clean(process.env.ADMIN_EMAIL, "admin@azrance.com").toLowerCase(),
  };
}
