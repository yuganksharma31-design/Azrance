import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { cleanEmail, isValidEmail, sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const name = sanitizeText(body?.name, 180);
    const email = cleanEmail(body?.email);
    const phone = sanitizeText(body?.phone, 32) || null;
    const message = sanitizeText(body?.message, 2000);

    if (!name || !isValidEmail(email) || message.length < 5) {
      return NextResponse.json(
        { detail: "Please provide your name, valid email, and inquiry message." },
        { status: 400 }
      );
    }

    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("contact_inquiries")
      .insert({ name, email, phone, message, status: "open" })
      .select("id")
      .single();

    if (error) throw new Error(error.message);

    return NextResponse.json(
      {
        received: true,
        id: data.id,
        message: "Our Mumbai concierge will reply within 24 hours.",
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Could not send message" },
      { status: 400 }
    );
  }
}
