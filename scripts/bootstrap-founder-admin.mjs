/**
 * Idempotent one-time Founder Super Admin Bootstrap Script.
 * Usage:
 *   FOUNDER_ADMIN_PASSWORD="StrongPassword123!" node scripts/bootstrap-founder-admin.mjs
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env / environment.
 * Never hardcodes passwords or grants admin privileges via public signup metadata.
 */
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

function loadEnvFile(filename) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;
  const content = fs.readFileSync(fullPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const FOUNDER_EMAIL = (process.env.FOUNDER_ADMIN_EMAIL || "mohmadyahmed04@gmail.com")
  .trim()
  .toLowerCase();
const FOUNDER_PASSWORD = process.env.FOUNDER_ADMIN_PASSWORD?.trim();

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const { data: listData, error: listErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listErr) {
    throw listErr;
  }

  let user = listData.users.find((u) => (u.email || "").toLowerCase() === FOUNDER_EMAIL);

  if (!user) {
    if (!FOUNDER_PASSWORD || FOUNDER_PASSWORD.length < 10) {
      console.error(
        "Founder user does not exist yet. Provide FOUNDER_ADMIN_PASSWORD (>= 10 chars) to create it.",
      );
      process.exit(1);
    }
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: FOUNDER_EMAIL,
      password: FOUNDER_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: "Recall Founder", preferred_locale: "ar" },
    });
    if (createErr || !created.user) {
      throw createErr || new Error("Failed to create founder user.");
    }
    user = created.user;
    console.log(`Created auth user for ${FOUNDER_EMAIL} (${user.id})`);
  } else {
    const updatePayload = { email_confirm: true };
    if (FOUNDER_PASSWORD) {
      if (FOUNDER_PASSWORD.length < 10) {
        console.error("FOUNDER_ADMIN_PASSWORD must be at least 10 characters.");
        process.exit(1);
      }
      updatePayload.password = FOUNDER_PASSWORD;
    }
    await admin.auth.admin.updateUserById(user.id, updatePayload);
    console.log(`Verified existing auth user ${FOUNDER_EMAIL} (${user.id})`);
  }

  const { error: profErr } = await admin.from("profiles").upsert(
    {
      user_id: user.id,
      email: FOUNDER_EMAIL,
      full_name: user.user_metadata?.full_name || "Recall Founder",
      preferred_locale: "ar",
      platform_role: "PLATFORM_ADMIN",
    },
    { onConflict: "user_id" },
  );

  if (profErr) {
    throw profErr;
  }

  console.log(`Founder Super Admin ready: ${FOUNDER_EMAIL} -> platform_role=PLATFORM_ADMIN`);
}

main().catch((err) => {
  console.error("Bootstrap failed:", err.message || err);
  process.exit(1);
});
