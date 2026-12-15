import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ reviewId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["support", "catalog_manager"]);
    const { reviewId } = await params;
    const body = await request.json();
    const moderationStatus = String(body?.moderation_status || "approved");
    if (!["pending", "approved", "rejected"].includes(moderationStatus)) {
      return NextResponse.json({ detail: "Invalid moderation_status" }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("reviews")
      .update({ moderation_status: moderationStatus })
      .eq("id", Number(reviewId))
      .select("id, moderation_status")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ detail: "Review not found" }, { status: 404 });

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "moderate_review",
      entityType: "review",
      entityId: reviewId,
      details: { moderation_status: moderationStatus },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(data);
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
