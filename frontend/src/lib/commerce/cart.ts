import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getCommerceConfig } from "@/lib/env";

export interface SerializedCartItem {
  id: number;
  variant_id: number;
  product_id: number;
  product_slug: string;
  product_name: string;
  category: string;
  size_label: string;
  sku: string;
  unit_price: number;
  compare_at_price: number | null;
  quantity: number;
  line_total: number;
  available_stock: number;
  weight_grams: number;
  contains_alcohol: boolean;
  is_returnable: boolean;
  image_url: string | null;
  all_variants: Array<{ id: number; size_label: string; price: number }>;
}

export interface SerializedCart {
  id: number;
  session_token: string;
  customer_id: number | null;
  coupon_code: string | null;
  items: SerializedCartItem[];
  item_count: number;
  subtotal: number;
  estimated_shipping: number;
  free_shipping_threshold: number;
}

export async function getOrCreateCart(
  sessionToken: string,
  customerId?: number | null,
  customerEmail?: string | null
) {
  const db = getSupabaseAdmin();
  const cleanToken = sessionToken.trim().slice(0, 128);
  if (!cleanToken) throw new Error("Missing cart session token");

  let { data: cart, error } = await db
    .from("carts")
    .select("id, session_token, customer_id, coupon_code, is_active, updated_at")
    .eq("session_token", cleanToken)
    .maybeSingle();

  if (error) throw new Error(`Failed to fetch cart: ${error.message}`);

  if (!cart) {
    const insertPayload: Record<string, unknown> = {
      session_token: cleanToken,
      customer_id: customerId ?? null,
      is_active: true,
    };
    const { data: created, error: createErr } = await db
      .from("carts")
      .insert(insertPayload)
      .select("id, session_token, customer_id, coupon_code, is_active, updated_at")
      .single();

    if (createErr) {
      // Handle race condition on unique session_token
      const retry = await db
        .from("carts")
        .select("id, session_token, customer_id, coupon_code, is_active, updated_at")
        .eq("session_token", cleanToken)
        .single();
      if (retry.error) throw new Error(`Failed to initialize cart: ${retry.error.message}`);
      cart = retry.data;
    } else {
      cart = created;
    }
  } else if (customerId && !cart.customer_id) {
    await db
      .from("carts")
      .update({
        customer_id: customerId,
        ...(customerEmail ? { customer_email: customerEmail } : {}),
      })
      .eq("id", cart.id);
    cart.customer_id = customerId;
  }

  return cart;
}

export async function serializeCart(sessionToken: string, customerId?: number | null): Promise<SerializedCart> {
  const commerce = getCommerceConfig();
  const db = getSupabaseAdmin();
  const cart = await getOrCreateCart(sessionToken, customerId);

  const { data: rawItems, error } = await db
    .from("cart_items")
    .select(`
      id,
      quantity,
      variant_id,
      product_variants!inner (
        id, product_id, sku, size_label, price, compare_at_price, weight_grams, is_returnable, is_active,
        products!inner (
          id, slug, name, category, contains_alcohol, is_active,
          product_images (image_url, is_primary, sort_order),
          product_variants (id, size_label, price, is_active, sort_order)
        )
      )
    `)
    .eq("cart_id", cart.id)
    .order("id", { ascending: true });

  if (error) throw new Error(`Failed to load cart items: ${error.message}`);

  const rows = (rawItems ?? []) as Array<Record<string, unknown>>;
  const variantIds = rows.map((r) => Number(r.variant_id));

  const invMap = new Map<number, number>();
  if (variantIds.length > 0) {
    const { data: invRows } = await db
      .from("inventory")
      .select("variant_id, quantity_on_hand, quantity_reserved, allow_backorder")
      .in("variant_id", variantIds);

    for (const inv of invRows ?? []) {
      const avail = Math.max(0, Number(inv.quantity_on_hand) - Number(inv.quantity_reserved));
      invMap.set(Number(inv.variant_id), inv.allow_backorder ? Math.max(avail, 99) : avail);
    }
  }

  const items: SerializedCartItem[] = [];
  let subtotal = 0;

  for (const r of rows) {
    const v = Array.isArray(r.product_variants) ? r.product_variants[0] : (r.product_variants as Record<string, unknown>);
    if (!v) continue;
    const p = Array.isArray(v.products) ? v.products[0] : (v.products as Record<string, unknown>);
    if (!p) continue;

    const imgs = ((p.product_images as Array<Record<string, unknown>>) ?? [])
      .slice()
      .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || Number(a.sort_order) - Number(b.sort_order));
    const allVars = ((p.product_variants as Array<Record<string, unknown>>) ?? [])
      .filter((av) => Boolean(av.is_active))
      .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))
      .map((av) => ({
        id: Number(av.id),
        size_label: String(av.size_label),
        price: Number(av.price),
      }));

    const unitPrice = Number(v.price);
    const qty = Number(r.quantity);
    const lineTotal = Math.round(unitPrice * qty * 100) / 100;
    subtotal += lineTotal;

    items.push({
      id: Number(r.id),
      variant_id: Number(v.id),
      product_id: Number(p.id),
      product_slug: String(p.slug),
      product_name: String(p.name),
      category: String(p.category),
      size_label: String(v.size_label),
      sku: String(v.sku),
      unit_price: unitPrice,
      compare_at_price: v.compare_at_price != null ? Number(v.compare_at_price) : null,
      quantity: qty,
      line_total: lineTotal,
      available_stock: invMap.get(Number(v.id)) ?? 0,
      weight_grams: Number(v.weight_grams ?? 280),
      contains_alcohol: Boolean(p.contains_alcohol),
      is_returnable: Boolean(v.is_returnable),
      image_url: imgs[0]?.image_url ? String(imgs[0].image_url) : null,
      all_variants: allVars,
    });
  }

  subtotal = Math.round(subtotal * 100) / 100;
  let freeThreshold = commerce.freeShippingThreshold;
  let flatFee = commerce.flatShippingFee;
  const { data: policyRow } = await db
    .from("store_settings")
    .select("value_json")
    .eq("key", "shipping_policy")
    .maybeSingle();
  if (policyRow?.value_json) {
    try {
      const parsed = JSON.parse(policyRow.value_json);
      if (parsed.free_shipping_threshold !== undefined) {
        freeThreshold = Number(parsed.free_shipping_threshold);
      }
      if (parsed.flat_shipping_fee !== undefined) {
        flatFee = Number(parsed.flat_shipping_fee);
      }
    } catch {
      // ignore malformed setting
    }
  }
  const estShipping =
    subtotal === 0 || freeThreshold <= 0 || flatFee <= 0 || subtotal >= freeThreshold ? 0 : flatFee;

  return {
    id: cart.id,
    session_token: cart.session_token,
    customer_id: cart.customer_id,
    coupon_code: cart.coupon_code,
    items,
    item_count: items.reduce((acc, i) => acc + i.quantity, 0),
    subtotal,
    estimated_shipping: estShipping,
    free_shipping_threshold: freeThreshold,
  };
}
