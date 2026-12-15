import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { sendEmailNotification } from "@/lib/commerce/notifications";
import { cleanEmail, isValidEmail, sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = cleanEmail(body?.email);
    const password = String(body?.password || "");
    const fullName = sanitizeText(body?.full_name, 180);
    const phone = sanitizeText(body?.phone, 32) || null;

    if (!isValidEmail(email)) {
      return NextResponse.json({ detail: "Please enter a valid email address" }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ detail: "Password must be at least 8 characters" }, { status: 400 });
    }
    if (!fullName) {
      return NextResponse.json({ detail: "Full name is required" }, { status: 400 });
    }

    const adminDb = getSupabaseAdmin();

    // Check if auth user already exists
    const { data: createdAuth, error: authErr } = await adminDb.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone },
    });

    if (authErr || !createdAuth.user) {
      const msg = authErr?.message || "Could not create account";
      if (msg.toLowerCase().includes("already") || msg.toLowerCase().includes("exists")) {
        return NextResponse.json({ detail: "An account with this email already exists" }, { status: 400 });
      }
      return NextResponse.json({ detail: msg }, { status: 400 });
    }

    // Link or create customer profile
    const { data: existingCust } = await adminDb
      .from("customers")
      .select("id")
      .eq("email", email)
      .maybeSingle();

    if (existingCust) {
      await adminDb
        .from("customers")
        .update({
          auth_user_id: createdAuth.user.id,
          full_name: fullName,
          ...(phone ? { phone } : {}),
        })
        .eq("id", existingCust.id);
    } else {
      await adminDb.from("customers").insert({
        auth_user_id: createdAuth.user.id,
        email,
        full_name: fullName,
        phone,
      });
    }

    // Sign in via SSR server client so cookies + access_token are issued
    const supabase = await createClient();
    const { data: sessionData, error: signInErr } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInErr || !sessionData.session) {
      return NextResponse.json({ detail: "Account created; please sign in." }, { status: 201 });
    }

    await sendEmailNotification({
      recipient: email,
      eventType: "account_registration",
      context: { customer_name: fullName, order_number: "" },
    });

    return NextResponse.json(
      {
        access_token: sessionData.session.access_token,
        token_type: "bearer",
        user: {
          id: createdAuth.user.id,
          email,
          full_name: fullName,
          phone,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Registration failed" },
      { status: 400 }
    );
  }
}
