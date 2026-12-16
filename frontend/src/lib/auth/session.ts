import "server-only";
import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { User } from "@supabase/supabase-js";

export interface AuthenticatedAdmin {
  id: number;
  auth_user_id: string | null;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
}

export interface AuthenticatedCustomer {
  authUser: User;
  customerId: number;
  email: string;
  fullName: string;
  phone: string | null;
}

async function resolveAuthUser(request?: NextRequest): Promise<User | null> {
  const adminDb = getSupabaseAdmin();

  // 1. Check Authorization: Bearer <access_token>
  const authHeader = request?.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const { data, error } = await adminDb.auth.getUser(token);
      if (!error && data.user) {
        return data.user;
      }
    }
  }

  // 2. Fallback to Supabase SSR cookie session
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (!error && data.user) {
      return data.user;
    }
  } catch {
    // cookies() may not be available in some contexts
  }

  return null;
}

export async function getOptionalCustomer(
  request?: NextRequest
): Promise<AuthenticatedCustomer | null> {
  const user = await resolveAuthUser(request);
  if (!user || !user.email) return null;

  const adminDb = getSupabaseAdmin();
  const emailClean = user.email.toLowerCase().trim();

  const { data: existingByAuth } = await adminDb
    .from("customers")
    .select("id, email, full_name, phone, auth_user_id")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (existingByAuth) {
    return {
      authUser: user,
      customerId: existingByAuth.id,
      email: existingByAuth.email,
      fullName: existingByAuth.full_name,
      phone: existingByAuth.phone,
    };
  }

  const { data: existingByEmail } = await adminDb
    .from("customers")
    .select("id, email, full_name, phone, auth_user_id")
    .eq("email", emailClean)
    .maybeSingle();

  if (existingByEmail) {
    if (!existingByEmail.auth_user_id) {
      await adminDb
        .from("customers")
        .update({ auth_user_id: user.id })
        .eq("id", existingByEmail.id);
    }
    return {
      authUser: user,
      customerId: existingByEmail.id,
      email: existingByEmail.email,
      fullName: existingByEmail.full_name,
      phone: existingByEmail.phone,
    };
  }

  // Auto-provision customer profile for authenticated Supabase Auth users
  const metaName =
    (user.user_metadata?.full_name as string | undefined) ||
    emailClean.split("@")[0];
  const metaPhone = (user.user_metadata?.phone as string | undefined) || null;

  const { data: created, error } = await adminDb
    .from("customers")
    .insert({
      auth_user_id: user.id,
      email: emailClean,
      full_name: metaName,
      phone: metaPhone,
    })
    .select("id, email, full_name, phone")
    .single();

  if (error || !created) return null;

  return {
    authUser: user,
    customerId: created.id,
    email: created.email,
    fullName: created.full_name,
    phone: created.phone,
  };
}

export async function requireCustomer(
  request: NextRequest
): Promise<AuthenticatedCustomer> {
  const customer = await getOptionalCustomer(request);
  if (!customer) {
    throw new AuthError("Authentication required", 401);
  }
  return customer;
}

export async function requireAdmin(
  request: NextRequest,
  allowedRoles?: string[]
): Promise<AuthenticatedAdmin> {
  const user = await resolveAuthUser(request);
  if (!user || !user.email) {
    throw new AuthError("Admin authentication required", 401);
  }

  const adminDb = getSupabaseAdmin();
  const emailClean = user.email.toLowerCase().trim();

  let { data: adminRow } = await adminDb
    .from("admin_users")
    .select("id, auth_user_id, email, full_name, role, is_active")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (!adminRow) {
    const res = await adminDb
      .from("admin_users")
      .select("id, auth_user_id, email, full_name, role, is_active")
      .ilike("email", emailClean)
      .maybeSingle();
    adminRow = res.data;

    if (adminRow && !adminRow.auth_user_id) {
      await adminDb
        .from("admin_users")
        .update({ auth_user_id: user.id })
        .eq("id", adminRow.id);
    }
  }

  if (!adminRow) {
    throw new AuthError("Administrator access denied", 403);
  }
  if (!adminRow.is_active) {
    throw new AuthError("Administrator account is inactive", 403);
  }

  if (
    allowedRoles &&
    allowedRoles.length > 0 &&
    adminRow.role !== "super_admin" &&
    !allowedRoles.includes(adminRow.role)
  ) {
    throw new AuthError(
      `Insufficient role permissions (required: ${allowedRoles.join(", ")})`,
      403
    );
  }

  return adminRow as AuthenticatedAdmin;
}

export async function recordAuditLog(params: {
  actorType: "admin" | "customer" | "system" | "webhook";
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: unknown;
  ipAddress?: string | null;
}) {
  try {
    const adminDb = getSupabaseAdmin();
    await adminDb.from("audit_logs").insert({
      actor_type: params.actorType,
      actor_id: params.actorId ?? null,
      actor_email: params.actorEmail ?? null,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      details_json: params.details ? JSON.stringify(params.details) : null,
      ip_address: params.ipAddress ?? null,
    });
  } catch (err) {
    console.warn("Failed to record audit log:", err);
  }
}

export function getClientIp(request: NextRequest): string | null {
  return (
    request.headers.get("x-nf-client-connection-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    null
  );
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}
