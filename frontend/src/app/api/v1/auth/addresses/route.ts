import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireCustomer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isValidIndianPincode, isValidPhone, sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const customer = await requireCustomer(request);
    const body = await request.json();

    const fullName = sanitizeText(body?.full_name, 180) || customer.fullName;
    const phone = sanitizeText(body?.phone, 32) || customer.phone || "";
    const house = sanitizeText(body?.house_building, 255);
    const street = sanitizeText(body?.street, 255);
    const landmark = sanitizeText(body?.landmark, 255) || null;
    const city = sanitizeText(body?.city, 120);
    const state = sanitizeText(body?.state, 120);
    const pincode = String(body?.pincode || "").trim();
    const country = sanitizeText(body?.country, 100) || "India";
    const isDefault = Boolean(body?.is_default);

    if (!house || !street || !city || !state || !isValidIndianPincode(pincode) || !isValidPhone(phone)) {
      return NextResponse.json(
        { detail: "Please complete all address fields with valid 10-digit phone and 6-digit pincode." },
        { status: 400 }
      );
    }

    const db = getSupabaseAdmin();
    if (isDefault) {
      await db
        .from("customer_addresses")
        .update({ is_default: false })
        .eq("customer_id", customer.customerId);
    }

    const { data, error } = await db
      .from("customer_addresses")
      .insert({
        customer_id: customer.customerId,
        full_name: fullName,
        phone,
        house_building: house,
        street,
        landmark,
        city,
        state,
        pincode,
        country,
        is_default: isDefault,
      })
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Could not save address" },
      { status }
    );
  }
}
