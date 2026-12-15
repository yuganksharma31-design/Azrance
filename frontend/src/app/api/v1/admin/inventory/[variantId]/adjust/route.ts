import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { manualAdjustStock } from "@/lib/commerce/inventory";
import { sanitizeText } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ variantId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["operations", "fulfillment", "catalog_manager"]);
    const { variantId } = await params;
    const vid = Number(variantId);
    const body = await request.json();

    const delta = Number(body?.delta ?? 0);
    const note = sanitizeText(body?.note || "Manual admin adjustment", 500);
    const thresh =
      body?.low_stock_threshold !== undefined && body?.low_stock_threshold !== null
        ? Number(body.low_stock_threshold)
        : undefined;

    const inv = await manualAdjustStock(vid, delta, note, admin.email, thresh);

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "adjust_inventory",
      entityType: "variant",
      entityId: String(vid),
      details: { delta, note, low_stock_threshold: thresh },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(inv);
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Inventory adjustment failed" },
      { status }
    );
  }
}
