import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

// Small .env.local reader so this script does not need an additional dotenv dependency.
function loadEnvFile(filePath) {
  try {
    const content = readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (!match) continue;
      const [, key, rawValue] = match;
      if (process.env[key] !== undefined) continue;
      let value = rawValue.trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  } catch {
    // Environment variables may also be supplied by the shell.
  }
}

loadEnvFile(resolve(process.cwd(), ".env.local"));

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in frontend/.env.local");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const seedPath = resolve(process.cwd(), "scripts/catalog.seed.json");
const products = JSON.parse(readFileSync(seedPath, "utf8"));

function fail(context, error) {
  if (error) throw new Error(`${context}: ${error.message || JSON.stringify(error)}`);
}

async function main() {
  let productCount = 0;
  let variantCount = 0;
  let noteCount = 0;
  let imageCount = 0;
  let relationCount = 0;

  for (const source of products) {
    const productRow = {
      slug: source.slug,
      name: source.name,
      subtitle: source.subtitle ?? null,
      inspired_by: source.inspired_by ?? null,
      category: source.category,
      collection_name: source.collection_name,
      scent_family: source.scent_family,
      concentration: source.concentration,
      occasions: source.occasions ?? null,
      atmosphere_theme: source.atmosphere_theme,
      liquid_color_hex: source.liquid_color_hex,
      short_description: source.short_description,
      fragrance_story: source.fragrance_story,
      is_bestseller: Boolean(source.is_bestseller),
      is_new_arrival: Boolean(source.is_new_arrival),
      is_signature: Boolean(source.is_signature),
      is_active: true,
      contains_alcohol: Boolean(source.contains_alcohol),
      is_dangerous_goods: Boolean(source.is_dangerous_goods),
      hsn_code: source.hsn_code || "33030050",
    };

    const { data: product, error: productError } = await supabase
      .from("products").upsert(productRow, { onConflict: "slug" }).select("id").single();
    fail(`Product ${source.slug}`, productError);
    productCount++;

    // Replace only this product's seed images and fragrance-note links; safe to rerun.
    fail(`Clear images for ${source.slug}`, (await supabase.from("product_images").delete().eq("product_id", product.id)).error);
    if (source.images?.length) {
      const imageRows = source.images.map((image, index) => ({
        product_id: product.id,
        image_url: image.image_url,
        alt_text: image.alt_text || `${source.name} fragrance`,
        is_primary: Boolean(image.is_primary),
        sort_order: Number(image.sort_order ?? index),
      }));
      fail(`Images for ${source.slug}`, (await supabase.from("product_images").insert(imageRows)).error);
      imageCount += imageRows.length;
    }

    for (const variantSource of source.variants || []) {
      const variantRow = {
        product_id: product.id,
        sku: variantSource.sku,
        size_label: variantSource.size_label,
        volume_ml: variantSource.volume_ml,
        price: variantSource.price,
        compare_at_price: variantSource.compare_at_price ?? null,
        weight_grams: variantSource.weight_grams || 280,
        is_tester: Boolean(variantSource.is_tester),
        is_returnable: Boolean(variantSource.is_returnable),
        is_active: Boolean(variantSource.is_active),
        sort_order: Number(variantSource.sort_order ?? 0),
      };
      const { data: variant, error: variantError } = await supabase
        .from("product_variants").upsert(variantRow, { onConflict: "sku" }).select("id").single();
      fail(`Variant ${variantSource.sku}`, variantError);
      variantCount++;

      // Do NOT import the fallback catalogue's demo stock count as real inventory.
      const { error: inventoryError } = await supabase.from("inventory").upsert({
        variant_id: variant.id,
        quantity_on_hand: 0,
        quantity_reserved: 0,
        low_stock_threshold: 10,
        allow_backorder: false,
      }, { onConflict: "variant_id", ignoreDuplicates: true });
      fail(`Inventory for ${variantSource.sku}`, inventoryError);
    }

    fail(`Clear fragrance links for ${source.slug}`, (await supabase.from("product_fragrance_notes").delete().eq("product_id", product.id)).error);
    const notesBySlug = new Map();
    for (const layer of ["top", "heart", "base"]) {
      for (const noteSource of source[`${layer}_notes`] || []) {
        notesBySlug.set(noteSource.slug, { ...noteSource, layer });
      }
    }
    for (const note of notesBySlug.values()) {
      const noteRow = {
        slug: note.slug,
        name: note.name,
        category: note.category,
        description: note.description,
        color_hex: note.color_hex || "#C6A66B",
        visual_shape: note.visual_shape || "orb",
      };
      const { data: savedNote, error: noteError } = await supabase
        .from("fragrance_notes").upsert(noteRow, { onConflict: "slug" }).select("id").single();
      fail(`Fragrance note ${note.slug}`, noteError);
      noteCount++;
      const { error: linkError } = await supabase.from("product_fragrance_notes").insert({
        product_id: product.id,
        note_id: savedNote.id,
        layer: note.layer,
        intensity: Number(note.intensity ?? 80),
        sort_order: Number(note.sort_order ?? 0),
      });
      fail(`Link note ${note.slug} to ${source.slug}`, linkError);
      relationCount++;
    }
  }

  console.log("\nAZRANCE catalogue import completed.");
  console.log({ products: productCount, variants: variantCount, images: imageCount, fragranceNotesUpserted: noteCount, productNoteLinks: relationCount });
  console.log("Inventory was initialized to ZERO for safety. Set actual stock quantities before enabling sales.");
}

main().catch((error) => {
  console.error("Catalogue import failed:", error.message);
  process.exit(1);
});
