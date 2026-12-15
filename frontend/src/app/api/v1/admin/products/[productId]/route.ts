import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { manualAdjustStock } from "@/lib/commerce/inventory";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ productId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["catalog_manager", "operations"]);
    const { productId } = await params;
    const id = Number(productId);
    const body = await request.json();
    const db = getSupabaseAdmin();

    const { data: product } = await db
      .from("products")
      .select("*, product_variants(*, inventory(*)), product_images(*)")
      .eq("id", id)
      .maybeSingle();

    if (!product) {
      return NextResponse.json({ detail: "Product not found" }, { status: 404 });
    }

    const allowedFields = [
      "name",
      "subtitle",
      "inspired_by",
      "category",
      "collection_name",
      "scent_family",
      "concentration",
      "occasions",
      "short_description",
      "fragrance_story",
      "is_bestseller",
      "is_new_arrival",
      "is_signature",
      "is_active",
      "contains_alcohol",
      "is_dangerous_goods",
      "atmosphere_theme",
      "liquid_color_hex",
      "meta_title",
      "meta_description",
      "hsn_code",
    ];

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const f of allowedFields) {
      if (body[f] !== undefined) {
        patch[f] = typeof body[f] === "string" ? sanitizeText(body[f], 4000) : body[f];
      }
    }

    await db.from("products").update(patch).eq("id", id);

    const variants = ((product.product_variants ?? []) as Array<Record<string, unknown>>).sort(
      (a, b) => Number(a.sort_order) - Number(b.sort_order)
    );

    if (variants[0]) {
      const varPatch: Record<string, unknown> = {};
      if (body.price !== undefined) varPatch.price = Number(body.price);
      if (body.compare_at_price !== undefined) {
        varPatch.compare_at_price = body.compare_at_price != null ? Number(body.compare_at_price) : null;
      }
      if (body.sku !== undefined) varPatch.sku = sanitizeText(body.sku, 100);
      if (Object.keys(varPatch).length > 0) {
        await db.from("product_variants").update(varPatch).eq("id", Number(variants[0].id));
      }
    }

    // Add new variant if supplied
    if (body.add_variant && typeof body.add_variant === "object") {
      const av = body.add_variant;
      const sizeLabel = sanitizeText(av.size_label || "50 ml", 64);
      const volMl = Number(av.volume_ml || 50);
      const isTester = sizeLabel.toLowerCase().includes("8ml") || sizeLabel.toLowerCase().includes("8 ml") || volMl <= 10;
      const { data: createdVar, error: varErr } = await db
        .from("product_variants")
        .insert({
          product_id: id,
          sku: sanitizeText(av.sku, 100).toUpperCase(),
          size_label: sizeLabel,
          volume_ml: volMl,
          price: Number(av.price),
          compare_at_price: av.compare_at_price ? Number(av.compare_at_price) : null,
          weight_grams: Math.max(50, Number(av.weight_grams ?? 280)),
          is_tester: isTester,
          is_returnable: !isTester,
          is_active: true,
          sort_order: variants.length,
        })
        .select("id")
        .single();
      if (varErr) throw new Error(varErr.message);

      if (createdVar) {
        const initQty = Math.max(0, Number(av.initial_stock ?? 0));
        await db.from("inventory").insert({
          variant_id: createdVar.id,
          quantity_on_hand: initQty,
          quantity_reserved: 0,
          low_stock_threshold: 10,
          allow_backorder: false,
        });
      }
    }

    // Update primary image URL
    if (body.image_url) {
      const newUrl = String(body.image_url).trim();
      const images = (product.product_images ?? []) as Array<Record<string, unknown>>;
      const primary = images.find((im) => im.is_primary) || images[0];
      if (primary) {
        await db.from("product_images").update({ image_url: newUrl }).eq("id", Number(primary.id));
      } else {
        await db.from("product_images").insert({
          product_id: id,
          image_url: newUrl,
          alt_text: `AZRANCE ${product.name}`,
          is_primary: true,
          sort_order: 0,
        });
      }
    }

    // Replace full image gallery if provided
    if (Array.isArray(body.images)) {
      await db.from("product_images").delete().eq("product_id", id);
      const rows = body.images
        .map((item: string | { image_url?: string; alt_text?: string; is_primary?: boolean }, idx: number) => {
          const url = typeof item === "string" ? item.trim() : String(item?.image_url || "").trim();
          if (!url) return null;
          return {
            product_id: id,
            image_url: url,
            alt_text: typeof item === "string" ? `AZRANCE ${product.name}` : sanitizeText(item.alt_text) || `AZRANCE ${product.name}`,
            is_primary: typeof item === "string" ? idx === 0 : Boolean(item.is_primary ?? idx === 0),
            sort_order: idx,
          };
        })
        .filter(Boolean);
      if (rows.length > 0) {
        await db.from("product_images").insert(rows);
      }
    }

    // Update fragrance notes
    if (body.notes && typeof body.notes === "object") {
      await db.from("product_fragrance_notes").delete().eq("product_id", id);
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
              product_id: id,
              note_id: noteObj.id,
              layer,
              intensity: layer === "base" ? 90 : layer === "heart" ? 82 : 76,
              sort_order: idx,
            });
          }
        }
      }
    }

    // Update inventory on-hand if requested from product editor
    if (body.quantity_on_hand !== undefined && variants[0]) {
      const invRaw = Array.isArray(variants[0].inventory)
        ? variants[0].inventory[0]
        : (variants[0].inventory as Record<string, unknown> | null);
      const currentOnHand = Number(invRaw?.quantity_on_hand ?? 0);
      const targetQty = Math.max(0, Number(body.quantity_on_hand));
      const delta = targetQty - currentOnHand;
      if (delta !== 0) {
        await manualAdjustStock(
          Number(variants[0].id),
          delta,
          "Stock updated via product editor",
          admin.email
        );
      }
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "update_product",
      entityType: "product",
      entityId: String(id),
      details: body,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ updated: true, id });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to update product" },
      { status }
    );
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["catalog_manager", "operations"]);
    const { productId } = await params;
    const id = Number(productId);
    const db = getSupabaseAdmin();

    const { data: existing } = await db.from("products").select("id, slug").eq("id", id).maybeSingle();
    if (!existing) {
      return NextResponse.json({ detail: "Product not found" }, { status: 404 });
    }

    await db.from("products").delete().eq("id", id);
    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "delete_product",
      entityType: "product",
      entityId: String(id),
      details: { slug: existing.slug },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ deleted: true });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to delete product" },
      { status }
    );
  }
}
