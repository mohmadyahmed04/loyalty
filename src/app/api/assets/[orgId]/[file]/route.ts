import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

const SAFE_FOLDER_RE = /^(?:[0-9a-f-]{36}|pending-[0-9a-f-]{36})$/i;
const SAFE_FILE_RE = /^(?:logo|bg)-[0-9]+-[0-9a-f]{12}\.(?:png|jpg|webp|svg)$/i;

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ orgId: string; file: string }> },
) {
  try {
    if (!getSupabasePublicEnv().isConfigured) {
      return new NextResponse("Not configured", { status: 404 });
    }

    const { orgId, file } = await context.params;
    if (!SAFE_FOLDER_RE.test(orgId) || !SAFE_FILE_RE.test(file)) {
      return new NextResponse("Not found", { status: 404 });
    }

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.storage
      .from("merchant-assets")
      .download(`${orgId}/${file}`);

    if (error || !data) {
      return new NextResponse("Not found", { status: 404 });
    }

    const ext = file.split(".").pop()?.toLowerCase() ?? "png";
    const contentType = MIME_BY_EXT[ext] ?? "application/octet-stream";
    const buffer = await data.arrayBuffer();

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
