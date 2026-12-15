import { NextRequest, NextResponse } from "next/server";
import { getServerConfig } from "@/lib/env";
import { requireAdmin } from "@/lib/auth/session";
import { expireStaleReservations } from "@/lib/commerce/inventory";

export const dynamic = "force-dynamic";

async function handleExpire(request: NextRequest) {
  const cfg = getServerConfig();
  const authHeader = request.headers.get("authorization") || "";
  const cronHeader = request.headers.get("x-cron-secret") || "";

  let authorized = false;
  if (cfg.cronSecret && (cronHeader === cfg.cronSecret || authHeader === `Bearer ${cfg.cronSecret}`)) {
    authorized = true;
  } else {
    try {
      await requireAdmin(request, ["operations"]);
      authorized = true;
    } catch {
      authorized = false;
    }
  }

  if (!authorized) {
    return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
  }

  const released = await expireStaleReservations();
  return NextResponse.json({ expired_orders_released: released, timestamp: new Date().toISOString() });
}

export async function POST(request: NextRequest) {
  return handleExpire(request);
}

export async function GET(request: NextRequest) {
  return handleExpire(request);
}
