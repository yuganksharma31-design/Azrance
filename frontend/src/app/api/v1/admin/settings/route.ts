import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerConfig } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();
    const cfg = getServerConfig();
    const { data, error } = await db.from("store_settings").select("*");
    if (error) throw new Error(error.message);

    const settings: Record<string, unknown> = {};
    for (const row of data ?? []) {
      try {
        settings[row.key] = JSON.parse(row.value_json);
      } catch {
        settings[row.key] = row.value_json;
      }
    }

    return NextResponse.json({
      settings,
      integrations: {
        razorpay_mode: cfg.razorpay.mode,
        razorpay_configured: cfg.razorpay.hasRealCredentials,
        razorpay_webhook_configured: cfg.razorpay.hasRealWebhookSecret,
        shiprocket_mode: cfg.shiprocket.mode,
        shiprocket_configured: cfg.shiprocket.hasRealCredentials,
        email_provider: cfg.email.provider,
        email_configured: cfg.email.configured,
        whatsapp_configured: cfg.whatsapp.configured,
      },
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
