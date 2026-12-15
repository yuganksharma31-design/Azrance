import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ kind: string }> };

function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cell);
        cell = "";
      } else if (ch === "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else if (ch !== "\r") {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim());
  const out: Array<Record<string, string>> = [];
  for (let r = 1; r < rows.length; r++) {
    const vals = rows[r];
    if (vals.length === 1 && vals[0].trim() === "") continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (vals[idx] ?? "").trim();
    });
    out.push(obj);
  }
  return out;
}

function slugify(val: string): string {
  return val.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
}

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["super_admin", "operations", "catalog_manager"]);
    const { kind } = await params;
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ detail: "CSV file is required" }, { status: 400 });
    }

    const raw = (await file.text()).replace(/^\uFEFF/, "");
    const rows = parseCsv(raw);
    const db = getSupabaseAdmin();
    let result: Record<string, number> = {};

    if (kind === "products") {
      let createdProducts = 0;
      let createdVariants = 0;
      let updated = 0;

      for (const row of rows) {
        const handle = row["Handle"] || "";
        const title = row["Title"] || "";
        if (!handle) continue;

        const slug = slugify(handle);
        let { data: product } = await db
          .from("products")
          .select("id")
          .or(`shopify_handle.eq.${handle},slug.eq.${slug}`)
          .maybeSingle();

        if (!product && title) {
          const body = (row["Body (HTML)"] || "").replace(/<[^>]+>/g, " ").trim();
          const { data: created } = await db
            .from("products")
            .insert({
              slug,
              shopify_handle: handle,
              name: title.slice(0, 255),
              category: "Unisex",
              collection_name: row["Type"] || "Beyond The Boundaries",
              scent_family: "Luxury Eau De Parfum",
              short_description: body.slice(0, 260) || title,
              fragrance_story: body || title,
              is_active: (row["Published"] || "true").toLowerCase() !== "false",
            })
            .select("id")
            .single();
          product = created;
          if (product) {
            createdProducts++;
            if (row["Image Src"]) {
              await db.from("product_images").insert({
                product_id: product.id,
                image_url: row["Image Src"],
                alt_text: title.slice(0, 255),
                is_primary: true,
                sort_order: 0,
              });
            }
          }
        }
        if (!product) continue;

        const sizeLabelRaw = row["Option1 Value"] || "50 ml";
        const sizeLabel = sizeLabelRaw.toLowerCase() === "default title" ? "50 ml" : sizeLabelRaw;
        const sku =
          row["Variant SKU"] ||
          `SHP-${handle.slice(0, 16).toUpperCase()}-${sizeLabel.replace(/\s+/g, "").toUpperCase()}`;
        const price = Number(row["Variant Price"] || 799);
        const compareAt = row["Variant Compare At Price"] ? Number(row["Variant Compare At Price"]) : null;
        const volMatch = sizeLabel.match(/(\d+)/);
        const volMl = volMatch ? Number(volMatch[1]) : 50;
        const qty = Math.max(0, Number(row["Variant Inventory Qty"] || 0));

        const { data: existingVar } = await db
          .from("product_variants")
          .select("id")
          .eq("sku", sku)
          .maybeSingle();

        if (!existingVar) {
          const isTester = sizeLabel.toLowerCase().includes("8ml") || sizeLabel.toLowerCase().includes("8 ml");
          const { data: createdVar } = await db
            .from("product_variants")
            .insert({
              product_id: product.id,
              sku,
              size_label: sizeLabel,
              volume_ml: volMl,
              price,
              compare_at_price: compareAt,
              weight_grams: Math.max(100, Number(row["Variant Grams"] || 280)),
              is_tester: isTester,
              is_returnable: !isTester,
            })
            .select("id")
            .single();
          if (createdVar) {
            const { data: inv } = await db
              .from("inventory")
              .insert({
                variant_id: createdVar.id,
                quantity_on_hand: qty,
                quantity_reserved: 0,
              })
              .select("id")
              .single();
            if (inv && qty > 0) {
              await db.from("inventory_movements").insert({
                inventory_id: inv.id,
                movement_type: "initial_seed",
                quantity_delta: qty,
                balance_after: qty,
                reference_type: "shopify_csv",
                reference_id: sku,
                note: "Imported from Shopify Products CSV",
                created_by: admin.email,
              });
            }
            createdVariants++;
          }
        } else {
          await db
            .from("product_variants")
            .update({ price, compare_at_price: compareAt })
            .eq("id", existingVar.id);
          updated++;
        }
      }
      result = { created_products: createdProducts, created_variants: createdVariants, updated };
    } else if (kind === "customers") {
      let created = 0;
      let updated = 0;
      for (const row of rows) {
        const email = (row["Email"] || "").toLowerCase().trim();
        if (!email) continue;
        const fullName =
          `${row["First Name"] || ""} ${row["Last Name"] || ""}`.trim() || email.split("@")[0];
        const phone = row["Phone"] || row["Default Address Phone"] || null;
        const { data: existing } = await db
          .from("customers")
          .select("id")
          .eq("email", email)
          .maybeSingle();
        if (!existing) {
          await db.from("customers").insert({
            email,
            full_name: fullName,
            phone,
            marketing_opt_in: ["yes", "true", "1"].includes((row["Accepts Email Marketing"] || "").toLowerCase()),
            shopify_customer_id: row["Customer ID"] || null,
            notes: row["Note"] || null,
          });
          created++;
        } else {
          await db
            .from("customers")
            .update({ full_name: fullName, ...(phone ? { phone } : {}) })
            .eq("id", existing.id);
          updated++;
        }
      }
      result = { created, updated };
    } else if (kind === "orders") {
      let createdOrders = 0;
      let skipped = 0;
      const seen = new Map<string, number>();

      for (const row of rows) {
        const orderName = row["Name"] || "";
        if (!orderName) continue;
        const orderNumber = `SHP-${orderName.replace(/^#/, "")}`;
        let orderId = seen.get(orderNumber);

        if (!orderId) {
          const { data: existing } = await db
            .from("orders")
            .select("id")
            .eq("order_number", orderNumber)
            .maybeSingle();
          if (existing) {
            skipped++;
            continue;
          }

          const email = (row["Email"] || "imported@azrance.com").toLowerCase().trim();
          const total = Number(row["Total"] || 0);
          const subtotal = Number(row["Subtotal"] || total);
          const shipping = Number(row["Shipping"] || 0);
          const taxes = Number(row["Taxes"] || 0);
          const discount = Number(row["Discount Amount"] || 0);
          const fin = (row["Financial Status"] || "paid").toLowerCase();
          const ful = (row["Fulfillment Status"] || "fulfilled").toLowerCase();
          const isCod = (row["Payment Method"] || "").toLowerCase().includes("cod");

          const { data: created } = await db
            .from("orders")
            .insert({
              order_number: orderNumber,
              customer_name: row["Shipping Name"] || row["Billing Name"] || email,
              customer_email: email,
              customer_phone: row["Shipping Phone"] || row["Phone"] || "0000000000",
              shipping_house_building: row["Shipping Address1"] || "Imported",
              shipping_street: row["Shipping Address2"] || row["Shipping Street"] || "Imported",
              shipping_city: row["Shipping City"] || "Mumbai",
              shipping_state: row["Shipping Province Name"] || row["Shipping Province"] || "Maharashtra",
              shipping_pincode: (row["Shipping Zip"] || "400095").replace(/^'/, ""),
              shipping_country: row["Shipping Country"] || "India",
              subtotal,
              discount_amount: discount,
              tax_amount: taxes,
              shipping_charge: shipping,
              total_amount: total,
              payment_method: isCod ? "cod" : "razorpay",
              order_status: ful === "fulfilled" ? "Delivered" : "Confirmed",
              payment_status: fin === "paid" ? "captured" : "pending",
              shipping_status: ful === "fulfilled" ? "delivered" : "not_created",
              shopify_order_id: row["Id"] || orderName,
              stock_deducted: true,
            })
            .select("id")
            .single();
          if (created && created.id) {
            const newId = Number(created.id);
            orderId = newId;
            seen.set(orderNumber, newId);
            createdOrders++;
          }
        }

        if (orderId && row["Lineitem name"]) {
          const qty = Math.max(1, Number(row["Lineitem quantity"] || 1));
          const unitP = Number(row["Lineitem price"] || 0);
          await db.from("order_items").insert({
            order_id: orderId,
            product_name: row["Lineitem name"],
            variant_label: "50 ml",
            sku: row["Lineitem sku"] || "SHP-IMPORT",
            unit_price: unitP,
            quantity: qty,
            line_total: Math.round(unitP * qty * 100) / 100,
          });
        }
      }
      result = { created_orders: createdOrders, skipped_existing: skipped };
    } else {
      return NextResponse.json(
        { detail: "Unsupported import kind; use products, customers, or orders" },
        { status: 400 }
      );
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: `shopify_import_${kind}`,
      entityType: "migration",
      details: result,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(result);
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Import failed" }, { status });
  }
}
