import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    return NextResponse.json({
      id: admin.id,
      email: admin.email,
      full_name: admin.full_name,
      role: admin.role,
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 401;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Unauthorized" },
      { status }
    );
  }
}
