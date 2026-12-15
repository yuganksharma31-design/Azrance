import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getEmailConfig, getRazorpayConfig, getShiprocketConfig, getWhatsappConfig } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();
    const rzpCfg = getRazorpayConfig();
    const srCfg = getShiprocketConfig();
    const emailCfg = getEmailConfig();
    const waCfg = getWhatsappConfig();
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
        razorpay_mode: rzpCfg.mode,
        razorpay_configured: rzpCfg.hasRealCredentials,
        razorpay_webhook_configured: rzpCfg.hasRealWebhookSecret,
        shiprocket_mode: srCfg.mode,
        shiprocket_configured: srCfg.hasRealCredentials,
        email_provider: emailCfg.provider,
        email_configured: emailCfg.configured,
        whatsapp_configured: waCfg.configured,
      },
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
