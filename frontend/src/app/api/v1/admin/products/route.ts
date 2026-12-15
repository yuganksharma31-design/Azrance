import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const db = getSupabaseAdmin();

    const { data: products, error } = await db
      .from("products")
      .select(`
        *,
        product_images (id, image_url, alt_text, is_primary, sort_order),
        product_variants (
          id, sku, size_label, volume_ml, price, compare_at_price, weight_grams,
          is_tester, is_returnable, is_active, sort_order,
          inventory (quantity_on_hand, quantity_reserved, low_stock_threshold)
        ),
        product_fragrance_notes (
          layer, intensity, sort_order,
          fragrance_notes (id, slug, name, category, description, color_hex, visual_shape)
        )
      `)
      .order("id", { ascending: true });

    if (error) throw new Error(error.message);

    const mapped = (products ?? []).map((p: Record<string, unknown>) => {
      const variants = ((p.product_variants as Array<Record<string, unknown>>) ?? [])
        .slice()
        .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))
        .map((v) => {
          const inv = Array.isArray(v.inventory) ? v.inventory[0] : (v.inventory as Record<string, unknown> | null);
          const onHand = Number(inv?.quantity_on_hand ?? 0);
          const reserved = Number(inv?.quantity_reserved ?? 0);
          const avail = Math.max(0, onHand - reserved);
          const thresh = Number(inv?.low_stock_threshold ?? 10);
          return {
            ...v,
            price: Number(v.price),
            compare_at_price: v.compare_at_price != null ? Number(v.compare_at_price) : null,
            quantity_on_hand: onHand,
            quantity_reserved: reserved,
            available_stock: avail,
            low_stock: avail <= thresh,
          };
        });

      const noteLinks = ((p.product_fragrance_notes as Array<Record<string, unknown>>) ?? [])
        .slice()
        .sort((a, b) => Number(a.sort_order) - Number(b.sort_order));

      const notesByLayer = (layer: string) =>
        noteLinks
          .filter((l) => l.layer === layer)
          .map((l) => {
            const n = Array.isArray(l.fragrance_notes) ? l.fragrance_notes[0] : l.fragrance_notes;
            return n ? { ...n, layer, intensity: l.intensity } : null;
          })
          .filter(Boolean);

      return {
        ...p,
        images: ((p.product_images as Array<Record<string, unknown>>) ?? [])
          .slice()
          .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || Number(a.sort_order) - Number(b.sort_order)),
        variants,
        top_notes: notesByLayer("top"),
        heart_notes: notesByLayer("heart"),
        base_notes: notesByLayer("base"),
      };
    });

    return NextResponse.json({ products: mapped });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request, ["catalog_manager", "operations"]);
    const body = await request.json();
    const db = getSupabaseAdmin();

    const slug = sanitizeText(body?.slug, 200).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");
    const name = sanitizeText(body?.name, 255);
    const sku = sanitizeText(body?.sku, 100).toUpperCase();
    if (!slug || !name || !sku) {
      return NextResponse.json({ detail: "slug, name, and sku are required" }, { status: 400 });
    }

    const { data: existing } = await db.from("products").select("id").eq("slug", slug).maybeSingle();
    if (existing) {
      return NextResponse.json({ detail: "Product slug already exists" }, { status: 400 });
    }

    const { data: product, error: prodErr } = await db
      .from("products")
      .insert({
        slug,
        name,
        subtitle: sanitizeText(body?.subtitle, 255) || null,
        inspired_by: sanitizeText(body?.inspired_by, 255) || null,
        category: sanitizeText(body?.category || "Unisex", 80),
        collection_name: sanitizeText(body?.collection_name || "Beyond The Boundaries", 120),
        scent_family: sanitizeText(body?.scent_family || "Amber & Oud", 120),
        concentration: sanitizeText(body?.concentration || "Eau De Parfum", 80),
        occasions: sanitizeText(body?.occasions, 255) || null,
        atmosphere_theme: sanitizeText(body?.atmosphere_theme || "amber", 60),
        liquid_color_hex: sanitizeText(body?.liquid_color_hex || "#C6A66B", 16),
        short_description: sanitizeText(body?.short_description || name, 1000),
        fragrance_story: sanitizeText(body?.fragrance_story || body?.short_description || name, 4000),
        is_bestseller: Boolean(body?.is_bestseller),
        is_new_arrival: Boolean(body?.is_new_arrival),
        is_signature: Boolean(body?.is_signature),
        is_active: body?.is_active !== undefined ? Boolean(body.is_active) : true,
        contains_alcohol: body?.contains_alcohol !== undefined ? Boolean(body.contains_alcohol) : true,
        is_dangerous_goods: body?.is_dangerous_goods !== undefined ? Boolean(body.is_dangerous_goods) : true,
        hsn_code: sanitizeText(body?.hsn_code || "33030050", 32),
        meta_title: sanitizeText(body?.meta_title, 255) || null,
        meta_description: sanitizeText(body?.meta_description, 500) || null,
      })
      .select("id, slug")
      .single();

    if (prodErr || !product) throw new Error(prodErr?.message || "Failed to create product");

    if (body?.image_url) {
      await db.from("product_images").insert({
        product_id: product.id,
        image_url: String(body.image_url).trim(),
        alt_text: `AZRANCE ${name}`,
        is_primary: true,
        sort_order: 0,
      });
    }

    const sizeLabel = sanitizeText(body?.size_label || "50 ml", 64);
    const volumeMl = Number(body?.volume_ml || 50);
    const isTester = sizeLabel.toLowerCase().includes("8ml") || sizeLabel.toLowerCase().includes("8 ml") || volumeMl <= 10;

    const { data: variant, error: varErr } = await db
      .from("product_variants")
      .insert({
        product_id: product.id,
        sku,
        size_label: sizeLabel,
        volume_ml: volumeMl,
        price: Number(body?.price ?? 799),
        compare_at_price: body?.compare_at_price ? Number(body.compare_at_price) : null,
        weight_grams: Math.max(50, Number(body?.weight_grams ?? 280)),
        is_tester: isTester,
        is_returnable: !isTester,
        is_active: true,
      })
      .select("id, sku")
      .single();

    if (varErr || !variant) throw new Error(varErr?.message || "Failed to create variant");

    const initialStock = Math.max(0, Number(body?.initial_stock ?? 0));
    const { data: inv } = await db
      .from("inventory")
      .insert({
        variant_id: variant.id,
        quantity_on_hand: initialStock,
        quantity_reserved: 0,
        low_stock_threshold: Number(body?.low_stock_threshold ?? 10),
        allow_backorder: false,
      })
      .select("id")
      .single();

    if (inv) {
      await db.from("inventory_movements").insert({
        inventory_id: inv.id,
        movement_type: "initial_seed",
        quantity_delta: initialStock,
        balance_after: initialStock,
        reference_type: "admin",
        reference_id: admin.email,
        note: "Created product via admin dashboard",
        created_by: admin.email,
      });
    }

    if (body?.notes && typeof body.notes === "object") {
      for (const layer of ["top", "heart", "base"] as const) {
        const raw = body.notes[layer];
        const list: string[] = Array.isArray(raw)
          ? raw
          : typeof raw === "string"
          ? raw.split(",").map((s: string) => s.trim()).filter(Boolean)
          : [];
        for (let idx = 0; idx < list.length; idx++) {
          const { data: noteObj } = await db
            .from("fragrance_notes")
            .select("id")
            .ilike("name", list[idx])
            .maybeSingle();
          if (noteObj) {
            await db.from("product_fragrance_notes").insert({
              product_id: product.id,
              note_id: noteObj.id,
              layer,
              intensity: layer === "base" ? 90 : layer === "heart" ? 82 : 76,
              sort_order: idx,
            });
          }
        }
      }
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "create_product",
      entityType: "product",
      entityId: String(product.id),
      details: { slug: product.slug, sku: variant.sku },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ id: product.id, slug: product.slug, sku: variant.sku }, { status: 201 });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to create product" },
      { status }
    );
  }
}
