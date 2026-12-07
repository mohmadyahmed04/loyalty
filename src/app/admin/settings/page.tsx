import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { AdminSettingsClient } from "@/components/admin/admin-settings-client";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const admin = createSupabaseAdminClient();

  const { data } = await admin
    .from("platform_settings")
    .select("value")
    .eq("key", "instapay_payment_config")
    .maybeSingle();

  const cfg = (data?.value ?? {}) as Record<string, string | undefined>;

  return (
    <AdminSettingsClient
      locale={locale}
      initialConfig={{
        instapay_handle: cfg.instapay_handle || "recall.pay@instapay",
        recipient_name: cfg.recipient_name || "RECALL SaaS Payments",
        wallet_phone: cfg.wallet_phone || "",
        bank_name: cfg.bank_name || "InstaPay Egypt",
        instructions_en: cfg.instructions_en || "",
        instructions_ar: cfg.instructions_ar || "",
      }}
    />
  );
}
