import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { approveReturnAndScheduleReversePickup } from "@/lib/commerce/orders";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ returnId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["operations", "support"]);
    const { returnId } = await params;
    const updated = await approveReturnAndScheduleReversePickup(Number(returnId), admin.email);

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "approve_return",
      entityType: "return",
      entityId: returnId,
      details: { rma_number: updated?.rma_number },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      rma_number: updated?.rma_number,
      status: updated?.status,
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
