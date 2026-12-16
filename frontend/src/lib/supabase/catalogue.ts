import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type {
  FragranceNote,
  Product,
  ProductImage,
  ProductVariant,
} from "@/lib/types";

type CatalogueFilters = {
  category?: string;
  collection?: string;
  bestseller?: string;
  search?: string;
  scentFamily?: string;
  sort?: string;
  inStockOnly?: boolean;
};

type RawNoteLink = {
  layer: "top" | "heart" | "base";
  intensity: number;
  sort_order: number;
  fragrance_notes: FragranceNote | FragranceNote[] | null;
};

type RawVariant = ProductVariant & { sort_order: number };

type RawProduct = Omit<
  Product,
  | "images"
  | "variants"
  | "top_notes"
  | "heart_notes"
  | "base_notes"
  | "average_rating"
  | "review_count"
> & {
  product_images: ProductImage[] | null;
  product_variants: RawVariant[] | null;
  product_fragrance_notes: RawNoteLink[] | null;
};

type SafeInventorySummary = {
  available_stock: number;
  low_stock: boolean;
  allow_backorder: boolean;
};

function asOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function matchesSearch(product: Product, search: string): boolean {
  const q = search.trim().toLocaleLowerCase();
  if (!q) return true;

  const noteNames = [
    ...product.top_notes,
    ...product.heart_notes,
    ...product.base_notes,
  ].map((note) => note.name);

  const haystack = [
    product.name,
    product.slug,
    product.subtitle ?? "",
    product.inspired_by ?? "",
    product.category,
    product.collection_name,
    product.scent_family,
    product.short_description,
    ...noteNames,
  ]
    .join(" ")
    .toLocaleLowerCase();

  return (
    haystack.includes(q) ||
    product.slug.includes(q.replace(/\s+/g, "-"))
  );
}

function mapProduct(
  row: RawProduct,
  reviewRows: Array<{ product_id: number; rating: number }>,
  invMap: Map<number, SafeInventorySummary>
): Product {
  const links = (row.product_fragrance_notes ?? [])
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order);

  const notesByLayer = (
    layer: "top" | "heart" | "base"
  ): FragranceNote[] =>
    links
      .filter((link) => link.layer === layer)
      .flatMap((link): FragranceNote[] => {
        const note = asOne(link.fragrance_notes);
        if (!note) return [];
        return [
          {
            id: note.id,
            slug: note.slug,
            name: note.name,
            category: note.category,
            description: note.description,
            color_hex: note.color_hex,
            visual_shape: note.visual_shape,
            layer: link.layer,
            intensity: link.intensity,
          },
        ];
      });

  const productReviews = reviewRows.filter(
    (review) => review.product_id === row.id
  );

  const averageRating = productReviews.length
    ? productReviews.reduce(
        (sum, review) => sum + Number(review.rating || 0),
        0
      ) / productReviews.length
    : 0;

  return {
    ...row,
    images: (row.product_images ?? [])
      .slice()
      .sort(
        (a, b) =>
          Number(b.is_primary) - Number(a.is_primary) ||
          a.sort_order - b.sort_order
      ),
    variants: (row.product_variants ?? [])
      .filter((variant) => variant.is_active)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((variant) => {
        const inv = invMap.get(variant.id);
        const avail = inv ? inv.available_stock : 0;
        return {
          ...variant,
          price: Number(variant.price),
          compare_at_price:
            variant.compare_at_price === null
              ? null
              : Number(variant.compare_at_price),
          available_stock: inv?.allow_backorder ? Math.max(avail, 1) : avail,
          low_stock: inv ? inv.low_stock : false,
        };
      }),
    top_notes: notesByLayer("top"),
    heart_notes: notesByLayer("heart"),
    base_notes: notesByLayer("base"),
    average_rating: Number(averageRating.toFixed(1)),
    review_count: productReviews.length,
  };
}

async function fetchSafeInventoryMap(variantIds: number[]): Promise<Map<number, SafeInventorySummary>> {
  const map = new Map<number, SafeInventorySummary>();
  if (variantIds.length === 0) return map;

  try {
    const adminDb = getSupabaseAdmin();
    const { data, error } = await adminDb
      .from("inventory")
      .select("variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold, allow_backorder")
      .in("variant_id", variantIds);

    if (error) {
      console.warn("Unable to read safe inventory summary:", error.message);
      return map;
    }

    for (const row of data ?? []) {
      const avail = Math.max(0, Number(row.quantity_on_hand ?? 0) - Number(row.quantity_reserved ?? 0));
      const thresh = Number(row.low_stock_threshold ?? 10);
      map.set(Number(row.variant_id), {
        available_stock: avail,
        low_stock: avail > 0 && avail <= thresh,
        allow_backorder: Boolean(row.allow_backorder),
      });
    }
  } catch (err) {
    console.warn("Safe inventory lookup error:", err);
  }
  return map;
}

export async function getCatalogueProducts(
  filters: CatalogueFilters = {}
): Promise<Product[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("products")
    .select(`
      id, slug, name, subtitle, inspired_by, category, collection_name,
      scent_family, concentration, occasions, atmosphere_theme, liquid_color_hex,
      short_description, fragrance_story, is_bestseller, is_new_arrival,
      is_signature, contains_alcohol, is_dangerous_goods, hsn_code,
      product_images (id, image_url, alt_text, is_primary, sort_order),
      product_variants (id, sku, size_label, volume_ml, price, compare_at_price,
        weight_grams, is_tester, is_returnable, is_active, sort_order),
      product_fragrance_notes (layer, intensity, sort_order,
        fragrance_notes (id, slug, name, category, description, color_hex, visual_shape))
    `)
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (error) {
    console.error("Supabase catalogue query failed:", error.message);
    throw new Error("Unable to load the AZRANCE catalogue");
  }

  const rows = (data ?? []) as unknown as RawProduct[];
  const ids = rows.map((row) => row.id);
  const variantIds = rows.flatMap((row) => (row.product_variants ?? []).map((v) => v.id));

  const [reviewRows, invMap] = await Promise.all([
    (async () => {
      if (!ids.length) return [];
      const { data: reviews, error: reviewError } = await supabase
        .from("reviews")
        .select("product_id, rating")
        .in("product_id", ids)
        .eq("moderation_status", "approved")
        .limit(1000);
      if (reviewError) {
        console.warn("Could not load catalogue review summaries:", reviewError.message);
        return [];
      }
      return (reviews ?? []) as Array<{ product_id: number; rating: number }>;
    })(),
    fetchSafeInventoryMap(variantIds),
  ]);

  let products = rows.map((row) => mapProduct(row, reviewRows, invMap));

  if (filters.category) {
    products = products.filter(
      (p) => p.category.toLowerCase() === filters.category!.toLowerCase()
    );
  }

  if (filters.collection) {
    products = products.filter(
      (p) => p.collection_name.toLowerCase() === filters.collection!.toLowerCase()
    );
  }

  if (filters.bestseller === "true") {
    products = products.filter((p) => p.is_bestseller);
  }

  if (filters.scentFamily) {
    products = products.filter(
      (p) => p.scent_family.toLowerCase() === filters.scentFamily!.toLowerCase()
    );
  }

  if (filters.inStockOnly) {
    products = products.filter((p) => p.variants.some((v) => v.available_stock > 0));
  }

  if (filters.search) {
    products = products.filter((p) => matchesSearch(p, filters.search!));
  }

  if (filters.sort === "price_asc") {
    products.sort((a, b) => (a.variants[0]?.price ?? 0) - (b.variants[0]?.price ?? 0));
  } else if (filters.sort === "price_desc") {
    products.sort((a, b) => (b.variants[0]?.price ?? 0) - (a.variants[0]?.price ?? 0));
  } else if (filters.sort === "bestseller") {
    products.sort((a, b) => Number(b.is_bestseller) - Number(a.is_bestseller) || a.name.localeCompare(b.name));
  } else if (filters.sort === "newest") {
    products.sort((a, b) => Number(b.is_new_arrival) - Number(a.is_new_arrival) || b.id - a.id);
  } else if (filters.sort === "rating") {
    products.sort((a, b) => b.average_rating - a.average_rating || b.review_count - a.review_count);
  }

  return products;
}

export async function getCatalogueProduct(slug: string): Promise<Product | null> {
  const products = await getCatalogueProducts();
  return products.find((product) => product.slug === slug) ?? null;
}

export async function getApprovedProductReviews(slug: string) {
  const supabase = await createClient();

  const { data: product, error: productError } = await supabase
    .from("products")
    .select("id")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (productError) {
    throw new Error("Unable to load product reviews");
  }
  if (!product) return [];

  const { data, error } = await supabase
    .from("reviews")
    .select("id, author_name, rating, title, body, is_verified_purchase, created_at")
    .eq("product_id", product.id)
    .eq("moderation_status", "approved")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    throw new Error("Unable to load product reviews");
  }

  return data ?? [];
}

export async function getFeaturedCatalogueReviews() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("reviews")
    .select(
      "id, author_name, rating, title, body, is_verified_purchase, products!inner(name, slug, is_active)"
    )
    .eq("moderation_status", "approved")
    .eq("products.is_active", true)
    .order("created_at", { ascending: false })
    .limit(6);

  if (error) {
    console.warn("Could not load featured reviews:", error.message);
    return [];
  }

  return (data ?? []).map((row: Record<string, unknown>) => {
    const prod = asOne(row.products as { name?: string; slug?: string } | Array<{ name?: string; slug?: string }>);
    return {
      id: Number(row.id),
      author_name: String(row.author_name ?? ""),
      rating: Number(row.rating ?? 5),
      title: String(row.title ?? ""),
      body: String(row.body ?? ""),
      is_verified_purchase: Boolean(row.is_verified_purchase),
      product_name: prod?.name ?? "AZRANCE Fragrance",
      product_slug: prod?.slug ?? "",
    };
  });
}
