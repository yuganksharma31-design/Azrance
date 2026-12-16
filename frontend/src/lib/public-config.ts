// Public, browser-safe configuration.
// ONLY add NEXT_PUBLIC_* values that are intentionally safe for client exposure.

export const publicConfig = {
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || "https://azrance.netlify.app").replace(/\/+$/, ""),
  supabaseUrl: (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim(),
  supabaseAnonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim(),
  gaMeasurementId: (process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || "").trim(),
  gscVerification: (process.env.NEXT_PUBLIC_GSC_VERIFICATION || "").trim(),
} as const;
