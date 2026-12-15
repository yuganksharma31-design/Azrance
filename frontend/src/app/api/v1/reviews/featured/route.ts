import { NextResponse } from "next/server";
import { getFeaturedCatalogueReviews } from "@/lib/supabase/catalogue";

export const dynamic = "force-dynamic";

export async function GET() {
  const reviews = await getFeaturedCatalogueReviews();
  return NextResponse.json({ reviews });
}
