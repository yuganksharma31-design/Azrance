import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { cleanEmail } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = cleanEmail(body?.email);
    const password = String(body?.password || "");

    if (!email || !password) {
      return NextResponse.json({ detail: "Email and password are required" }, { status: 400 });
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.session || !data.user) {
      return NextResponse.json({ detail: "Invalid email or password" }, { status: 401 });
    }

    const adminDb = getSupabaseAdmin();
    let { data: customer } = await adminDb
      .from("customers")
      .select("id, email, full_name, phone, auth_user_id")
      .eq("email", email)
      .maybeSingle();

    if (!customer) {
      const metaName =
        (data.user.user_metadata?.full_name as string | undefined) || email.split("@")[0];
      const { data: created } = await adminDb
        .from("customers")
        .insert({
          auth_user_id: data.user.id,
          email,
          full_name: metaName,
          phone: (data.user.user_metadata?.phone as string | undefined) || null,
        })
        .select("id, email, full_name, phone, auth_user_id")
        .single();
      customer = created;
    } else if (!customer.auth_user_id) {
      await adminDb
        .from("customers")
        .update({ auth_user_id: data.user.id })
        .eq("id", customer.id);
    }

    return NextResponse.json({
      access_token: data.session.access_token,
      token_type: "bearer",
      user: {
        id: data.user.id,
        email: customer?.email ?? email,
        full_name: customer?.full_name ?? email.split("@")[0],
        phone: customer?.phone ?? null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Login failed" },
      { status: 400 }
    );
  }
}
