import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = await createClient();

    const { error } = await supabase
      .from("products")
      .select("id")
      .limit(1);

    if (error) {
      console.error("Supabase query failed:", error.message);

      return NextResponse.json(
        { success: false, message: "Database query failed" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "AZRANCE connected to Supabase successfully",
    });
  } catch (error) {
    console.error("Supabase connection error:", error);

    return NextResponse.json(
      { success: false, message: "Supabase connection failed" },
      { status: 500 }
    );
  }
}