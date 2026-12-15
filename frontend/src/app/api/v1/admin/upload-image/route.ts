import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const ALLOWED_MIME = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/jpg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function POST(request: NextRequest) {
  try {
    await requireAdmin(request, ["catalog_manager", "operations"]);
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ detail: "Image file is required" }, { status: 400 });
    }
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ detail: "File size exceeds 5 MB limit" }, { status: 400 });
    }

    const ext = ALLOWED_MIME.get(file.type.toLowerCase());
    if (!ext) {
      return NextResponse.json(
        { detail: "Only JPG, PNG, and WEBP images are allowed" },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const fileName = `products/azr_${crypto.randomBytes(8).toString("hex")}.${ext}`;

    const db = getSupabaseAdmin();
    const { error: uploadErr } = await db.storage
      .from("azrance-products")
      .upload(fileName, bytes, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`Supabase Storage upload failed: ${uploadErr.message}`);
    }

    const { data: pub } = db.storage.from("azrance-products").getPublicUrl(fileName);
    return NextResponse.json({ image_url: pub.publicUrl, path: fileName });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Image upload failed" },
      { status }
    );
  }
}
