import { NextRequest, NextResponse } from "next/server";
import { getApprovedProductReviews } from "@/lib/supabase/catalogue";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { cleanEmail, isValidEmail, sanitizeText } from "@/lib/commerce/validation";

type RouteContext = { params: Promise<{ slug: string }> };

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { slug } = await params;
    const reviews = await getApprovedProductReviews(slug);
    return NextResponse.json({ reviews });
  } catch (error) {
    console.error("GET product reviews failed:", error);
    return NextResponse.json({ detail: "Unable to load reviews" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { slug } = await params;
    const body = await request.json();

    const authorName = sanitizeText(body?.author_name, 120);
    const authorEmail = cleanEmail(body?.author_email);
    const rating = Number(body?.rating);
    const title = sanitizeText(body?.title, 180);
    const revBody = sanitizeText(body?.body, 2000);

    if (!authorName || !isValidEmail(authorEmail) || !title || revBody.length < 10) {
      return NextResponse.json(
        { detail: "Please fill name, valid email, headline, and a review of at least 10 characters." },
        { status: 400 }
      );
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ detail: "Rating must be between 1 and 5" }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    const { data: product } = await db
      .from("products")
      .select("id")
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle();

    if (!product) {
      return NextResponse.json({ detail: "Product not found" }, { status: 404 });
    }

    // Verify genuine purchase against real orders
    const { data: verifiedMatch } = await db
      .from("orders")
      .select("id, order_items!inner(product_id)")
      .eq("customer_email", authorEmail)
      .eq("order_items.product_id", product.id)
      .in("order_status", ["Confirmed", "Processing", "Ready to Ship", "Shipped", "Delivered"])
      .limit(1);

    const isVerified = (verifiedMatch ?? []).length > 0;

    const { data: review, error } = await db
      .from("reviews")
      .insert({
        product_id: product.id,
        author_name: authorName,
        author_email: authorEmail,
        rating,
        title,
        body: revBody,
        is_verified_purchase: isVerified,
        moderation_status: "pending",
      })
      .select("id, moderation_status, is_verified_purchase")
      .single();

    if (error || !review) {
      throw new Error(error?.message || "Failed to save review");
    }

    return NextResponse.json(
      {
        id: review.id,
        moderation_status: review.moderation_status,
        is_verified_purchase: review.is_verified_purchase,
        message: "Thank you. Your review has been submitted for moderation.",
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Could not submit review" },
      { status: 400 }
    );
  }
}
