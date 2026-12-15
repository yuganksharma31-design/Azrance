import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();

    const { data, error } = await db
      .from("reviews")
      .select("*, products!inner(name)")
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);

    return NextResponse.json({
      reviews: (data ?? []).map((r: Record<string, unknown>) => {
        const prod = Array.isArray(r.products) ? r.products[0] : (r.products as Record<string, unknown>);
        return {
          id: r.id,
          product_name: prod?.name ?? "AZRANCE Fragrance",
          author_name: r.author_name,
          author_email: r.author_email,
          rating: r.rating,
          title: r.title,
          body: r.body,
          is_verified_purchase: r.is_verified_purchase,
          moderation_status: r.moderation_status,
          created_at: r.created_at,
        };
      }),
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
