import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireCustomer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const customer = await requireCustomer(request);
    const db = getSupabaseAdmin();

    const { data: profile } = await db
      .from("customers")
      .select("id, email, full_name, phone, whatsapp_opt_in, marketing_opt_in, created_at")
      .eq("id", customer.customerId)
      .single();

    const { data: addresses } = await db
      .from("customer_addresses")
      .select("*")
      .eq("customer_id", customer.customerId)
      .order("is_default", { ascending: false })
      .order("id", { ascending: false });

    return NextResponse.json({
      id: customer.customerId,
      email: profile?.email ?? customer.email,
      full_name: profile?.full_name ?? customer.fullName,
      phone: profile?.phone ?? customer.phone,
      whatsapp_opt_in: Boolean(profile?.whatsapp_opt_in),
      marketing_opt_in: Boolean(profile?.marketing_opt_in),
      created_at: profile?.created_at ?? null,
      addresses: addresses ?? [],
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 401;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Unauthorized" },
      { status }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const customer = await requireCustomer(request);
    const body = await request.json();
    const db = getSupabaseAdmin();

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.full_name !== undefined) {
      const name = sanitizeText(body.full_name, 180);
      if (!name) return NextResponse.json({ detail: "Name cannot be empty" }, { status: 400 });
      patch.full_name = name;
    }
    if (body.phone !== undefined) patch.phone = sanitizeText(body.phone, 32) || null;
    if (body.whatsapp_opt_in !== undefined) patch.whatsapp_opt_in = Boolean(body.whatsapp_opt_in);
    if (body.marketing_opt_in !== undefined) patch.marketing_opt_in = Boolean(body.marketing_opt_in);

    const { data, error } = await db
      .from("customers")
      .update(patch)
      .eq("id", customer.customerId)
      .select("id, email, full_name, phone, whatsapp_opt_in, marketing_opt_in")
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json(data);
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Update failed" },
      { status }
    );
  }
}
