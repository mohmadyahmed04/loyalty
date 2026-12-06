import { NextResponse } from "next/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

export async function GET() {
  const supabase = getSupabasePublicEnv();
  return NextResponse.json({
    ok: true,
    service: "loyalty-studio",
    supabaseConfigured: supabase.isConfigured,
    timestamp: new Date().toISOString(),
  });
}
