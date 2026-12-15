import { NextRequest, NextResponse } from "next/server";
import { AuthError, getClientIp, recordAuditLog, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ key: string }> };

export async function PUT(request: NextRequest, { params }: Ctx) {
  try {
    const admin = await requireAdmin(request, ["super_admin", "operations"]);
    const { key } = await params;
    const body = await request.json();
    const valueJson = JSON.stringify(body?.value !== undefined ? body.value : body);
    const db = getSupabaseAdmin();

    const { error } = await db
      .from("store_settings")
      .upsert(
        {
          key,
          value_json: valueJson,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" }
      );

    if (error) throw new Error(error.message);

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin.id),
      actorEmail: admin.email,
      action: "update_setting",
      entityType: "store_setting",
      entityId: key,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ updated: true, key });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json({ detail: err instanceof Error ? err.message : "Error" }, { status });
  }
}
