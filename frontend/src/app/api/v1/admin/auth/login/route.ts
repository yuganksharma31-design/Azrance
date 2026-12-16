import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getClientIp, recordAuditLog } from "@/lib/auth/session";
import { cleanEmail } from "@/lib/commerce/validation";

export const dynamic = "force-dynamic";

async function maybeBootstrapInitialAdmin(email: string, password: string) {
  const envEmail = (process.env["ADMIN_EMAIL"] || "").trim().toLowerCase();
  const envPass = process.env["ADMIN_PASSWORD"] || "";
  const envName = (process.env["ADMIN_FULL_NAME"] || "Store Administrator").trim();

  if (!envEmail || !envPass || email !== envEmail || password !== envPass) {
    return;
  }

  const adminDb = getSupabaseAdmin();
  const { count } = await adminDb
    .from("admin_users")
    .select("id", { count: "exact", head: true });

  if ((count ?? 0) > 0) return;

  // Create or find Supabase Auth user for the initial admin
  const { data: usersList } = await adminDb.auth.admin.listUsers();
  let authUser = usersList?.users?.find((u) => u.email?.toLowerCase() === envEmail);

  if (!authUser) {
    const { data: created, error } = await adminDb.auth.admin.createUser({
      email: envEmail,
      password: envPass,
      email_confirm: true,
      user_metadata: { full_name: envName, is_admin: true },
    });
    if (error || !created.user) return;
    authUser = created.user;
  }

  await adminDb.from("admin_users").insert({
    auth_user_id: authUser.id,
    email: envEmail,
    full_name: envName,
    role: "super_admin",
    is_active: true,
  });

  await recordAuditLog({
    actorType: "system",
    actorEmail: envEmail,
    action: "bootstrap_initial_admin",
    entityType: "admin_user",
    entityId: authUser.id,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = cleanEmail(body?.email);
    const password = String(body?.password || "");

    if (!email || !password) {
      return NextResponse.json({ detail: "Email and password are required" }, { status: 400 });
    }

    await maybeBootstrapInitialAdmin(email, password);

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.session || !data.user) {
      return NextResponse.json({ detail: "Invalid admin credentials" }, { status: 401 });
    }

    const adminDb = getSupabaseAdmin();
    let { data: adminRow } = await adminDb
      .from("admin_users")
      .select("id, auth_user_id, email, full_name, role, is_active")
      .eq("auth_user_id", data.user.id)
      .maybeSingle();

    if (!adminRow) {
      const res = await adminDb
        .from("admin_users")
        .select("id, auth_user_id, email, full_name, role, is_active")
        .ilike("email", email)
        .maybeSingle();
      adminRow = res.data;
      if (adminRow && !adminRow.auth_user_id) {
        await adminDb
          .from("admin_users")
          .update({ auth_user_id: data.user.id })
          .eq("id", adminRow.id);
      }
    }

    if (!adminRow) {
      return NextResponse.json({ detail: "Invalid admin credentials" }, { status: 403 });
    }
    if (!adminRow.is_active) {
      return NextResponse.json({ detail: "Admin account disabled" }, { status: 403 });
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: String(adminRow.id),
      actorEmail: adminRow.email,
      action: "admin_login",
      entityType: "admin_user",
      entityId: String(adminRow.id),
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      access_token: data.session.access_token,
      token_type: "bearer",
      admin: {
        id: adminRow.id,
        email: adminRow.email,
        full_name: adminRow.full_name,
        role: adminRow.role,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Admin login failed" },
      { status: 400 }
    );
  }
}
