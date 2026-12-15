import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireCustomer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const customer = await requireCustomer(request);
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("wishlists")
      .select("id, product_id, created_at, products(id, slug, name, category, collection_name, product_images(image_url, is_primary), product_variants(price))")
      .eq("customer_id", customer.customerId)
      .order("created_at", { ascending: false });

    if (error) {
      // Graceful fallback if wishlists migration is not yet applied
      if (/relation .* does not exist/i.test(error.message) || error.code === "PGRST205") {
        return NextResponse.json({ items: [], migration_pending: true });
      }
      throw new Error(error.message);
    }

    return NextResponse.json({ items: data ?? [] });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 401;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Unauthorized" },
      { status }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const customer = await requireCustomer(request);
    const body = await request.json();
    const productId = Number(body?.product_id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ detail: "Invalid product_id" }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    const { error } = await db
      .from("wishlists")
      .upsert(
        { customer_id: customer.customerId, product_id: productId },
        { onConflict: "customer_id,product_id", ignoreDuplicates: true }
      );

    if (error) {
      if (/relation .* does not exist/i.test(error.message) || error.code === "PGRST205") {
        return NextResponse.json({ saved: false, migration_pending: true }, { status: 503 });
      }
      throw new Error(error.message);
    }

    return NextResponse.json({ saved: true, product_id: productId });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Could not save wishlist item" },
      { status }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const customer = await requireCustomer(request);
    const productId = Number(request.nextUrl.searchParams.get("product_id"));
    if (!Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ detail: "Invalid product_id" }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    await db
      .from("wishlists")
      .delete()
      .eq("customer_id", customer.customerId)
      .eq("product_id", productId);

    return NextResponse.json({ removed: true, product_id: productId });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to remove wishlist item" },
      { status }
    );
  }
}
