import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { cleanEmail, isValidEmail, sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = cleanEmail(body?.email);
    const source = sanitizeText(body?.source || "homepage", 60) || "homepage";

    if (!isValidEmail(email)) {
      return NextResponse.json({ detail: "Please enter a valid email address" }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    const { data: existing } = await db
      .from("newsletter_subscribers")
      .select("id, is_active")
      .eq("email", email)
      .maybeSingle();

    if (existing) {
      if (!existing.is_active) {
        await db.from("newsletter_subscribers").update({ is_active: true }).eq("id", existing.id);
        return NextResponse.json({
          subscribed: true,
          duplicate: false,
          message: "Welcome back to AZRANCE.",
        });
      }
      return NextResponse.json({
        subscribed: true,
        duplicate: true,
        message: "This email is already subscribed to AZRANCE.",
      });
    }

    await db.from("newsletter_subscribers").insert({ email, source, is_active: true });
    return NextResponse.json({
      subscribed: true,
      duplicate: false,
      message: "You are now on the AZRANCE private list.",
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Subscription failed" },
      { status: 400 }
    );
  }
}
