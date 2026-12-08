import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: "Not authenticated." }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("platform_role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (profile?.platform_role !== "PLATFORM_ADMIN") {
    await supabase.auth.signOut();
    return NextResponse.json(
      { ok: false, error: "Unauthorized: Super Admin privileges required." },
      { status: 403 },
    );
  }

  return NextResponse.json({ ok: true, role: "SUPER_ADMIN" });
}
