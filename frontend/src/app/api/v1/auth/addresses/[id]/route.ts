import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireCustomer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    const customer = await requireCustomer(request);
    const { id } = await params;
    const addrId = Number(id);
    if (!Number.isInteger(addrId) || addrId <= 0) {
      return NextResponse.json({ detail: "Invalid address id" }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    await db
      .from("customer_addresses")
      .delete()
      .eq("id", addrId)
      .eq("customer_id", customer.customerId);

    return NextResponse.json({ deleted: true });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to delete address" },
      { status }
    );
  }
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const customer = await requireCustomer(request);
    const { id } = await params;
    const addrId = Number(id);
    const body = await request.json();
    const db = getSupabaseAdmin();

    if (body?.is_default) {
      await db
        .from("customer_addresses")
        .update({ is_default: false })
        .eq("customer_id", customer.customerId);
    }

    const { data, error } = await db
      .from("customer_addresses")
      .update({
        ...(body.is_default !== undefined ? { is_default: Boolean(body.is_default) } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", addrId)
      .eq("customer_id", customer.customerId)
      .select("*")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ detail: "Address not found" }, { status: 404 });
    return NextResponse.json(data);
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to update address" },
      { status }
    );
  }
}
