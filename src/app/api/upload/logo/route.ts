import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAuthContext } from "@/lib/auth/session";

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

function detectImageTypeFromMagic(
  buf: Uint8Array,
  declaredMime: string,
): { mime: string; ext: string } | null {
  if (buf.length < 4) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: "image/png", ext: "png" };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  if (declaredMime === "image/svg+xml" || declaredMime === "text/xml" || declaredMime === "") {
    const head = Buffer.from(buf.slice(0, 512)).toString("utf8").toLowerCase();
    if (head.includes("<svg") && !head.includes("<script") && !head.includes("onload=") && !head.includes("onerror=")) {
      return { mime: "image/svg+xml", ext: "svg" };
    }
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext();
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const kind = String(formData.get("kind") || "logo") === "background" ? "bg" : "logo";
    const orgIdFromForm = formData.get("organizationId")?.toString() || auth.membership?.organizationId;

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No image file provided" }, { status: 400 });
    }

    if (file.size <= 0 || file.size > MAX_BYTES) {
      return NextResponse.json({ error: "حجم الصورة يجب أن يكون أقل من 2 ميجابايت (File must be under 2 MB)" }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const detected = detectImageTypeFromMagic(bytes, file.type);
    if (!detected) {
      return NextResponse.json(
        { error: "صيغة الصورة غير مدعومة. يرجى رفع PNG أو JPG أو WebP أو SVG." },
        { status: 400 },
      );
    }
    const { mime: safeMime, ext } = detected;

    // Determine folder scope: either verified owner orgId or user staging folder during step 1 onboarding
    let folder = `pending-${auth.user.id}`;
    if (orgIdFromForm && auth.membership?.organizationId === orgIdFromForm && auth.membership.role === "OWNER") {
      folder = orgIdFromForm;
    }

    const filename = `${kind}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
    const storagePath = `${folder}/${filename}`;

    // Use admin client after strict auth & folder verification so initial onboarding before org creation also succeeds safely
    const admin = createSupabaseAdminClient();
    const { error: uploadError } = await admin.storage
      .from("merchant-assets")
      .upload(storagePath, bytes, {
        contentType: safeMime,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }

    const publicAssetUrl = `/api/assets/${encodeURIComponent(folder)}/${encodeURIComponent(filename)}`;

    // Keep user session client imported cleanly if needed later
    void createSupabaseServerClient;

    return NextResponse.json({
      url: publicAssetUrl,
      storagePath,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 },
    );
  }
}
