import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();

    const { data: colTable, error } = await db
      .from("collections")
      .select("*")
      .order("sort_order", { ascending: true });

    const { data: products } = await db
      .from("products")
      .select("collection_name, category, is_active");

    const counts = new Map<string, number>();
    for (const p of products ?? []) {
      counts.set(p.collection_name, (counts.get(p.collection_name) ?? 0) + 1);
    }

    if (!error && colTable) {
      return NextResponse.json({
        collections: colTable.map((c) => ({
          ...c,
          product_count: counts.get(c.name) ?? 0,
        })),
      });
    }

    // Fallback derived from products if collections migration is not yet applied
    const derived = Array.from(counts.entries()).map(([name, product_count], idx) => ({
      id: idx + 1,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name,
      description: null,
      is_active: true,
      product_count,
    }));
    return NextResponse.json({ collections: derived, derived_from_products: true });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireAdmin(request, ["catalog_manager", "operations"]);
    const body = await request.json();
    const name = sanitizeText(body?.name, 160);
    const slug = sanitizeText(body?.slug || name, 120)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-|-$/g, "");
    if (!name || !slug) {
      return NextResponse.json({ detail: "Collection name is required" }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("collections")
      .upsert(
        {
          slug,
          name,
          description: sanitizeText(body?.description, 1000) || null,
          image_url: body?.image_url ? String(body.image_url).trim() : null,
          seo_title: sanitizeText(body?.seo_title, 255) || null,
          seo_description: sanitizeText(body?.seo_description, 500) || null,
          sort_order: Number(body?.sort_order ?? 0),
          is_active: body?.is_active !== undefined ? Boolean(body.is_active) : true,
        },
        { onConflict: "slug" }
      )
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
