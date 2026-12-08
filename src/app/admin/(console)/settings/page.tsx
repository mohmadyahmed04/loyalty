import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { AdminSettingsClient } from "@/components/admin/admin-settings-client";

export const dynamic = "force-dynamic";

const DEFAULT_AR_INSTRUCTIONS =
  "افتح تطبيق إنستاباي، اختر إرسال نقود، ثم اختر التحويل إلى رقم موبايل مرتبط بإنستاباي. أدخل الرقم 01122380962، وتأكد من اسم المستلم الصحيح قبل تحويل مبلغ 300 جنيه، ثم ارفع صورة إيصال التحويل.";
const DEFAULT_EN_INSTRUCTIONS =
  "Open the InstaPay app, choose Send Money, and select Transfer to a Mobile Number linked to InstaPay. Enter 01122380962, verify the recipient name before transferring 300 EGP, then upload your transfer receipt screenshot.";

export default async function AdminSettingsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const admin = createSupabaseAdminClient();

  const [{ data }, { data: starterPlan }] = await Promise.all([
    admin
      .from("platform_settings")
      .select("value")
      .eq("key", "instapay_payment_config")
      .maybeSingle(),
    admin.from("plans").select("price_egp").eq("code", "starter").maybeSingle(),
  ]);

  const cfg = (data?.value ?? {}) as Record<string, unknown>;
  const rawPhone =
    typeof cfg.recipient_phone === "string" && cfg.recipient_phone.trim()
      ? cfg.recipient_phone.trim()
      : typeof cfg.wallet_phone === "string" && cfg.wallet_phone.trim()
        ? cfg.wallet_phone.trim()
        : process.env.INSTAPAY_RECIPIENT_PHONE?.trim() || "01122380962";

  const rawIpa =
    typeof cfg.recipient_ipa === "string"
      ? cfg.recipient_ipa
      : typeof cfg.instapay_handle === "string" && cfg.instapay_handle !== "recall.pay@instapay"
        ? cfg.instapay_handle
        : "";

  const rawName =
    typeof cfg.recipient_name === "string" && cfg.recipient_name !== "RECALL SaaS Payments"
      ? cfg.recipient_name
      : "";

  return (
    <AdminSettingsClient
      locale={locale}
      initialConfig={{
        payment_method: "INSTAPAY",
        transfer_type: cfg.transfer_type === "IPA" ? "IPA" : "MOBILE_NUMBER",
        recipient_phone: rawPhone,
        recipient_ipa: rawIpa,
        ipa_enabled: Boolean(cfg.ipa_enabled),
        recipient_name: rawName,
        enabled_payment_methods: Array.isArray(cfg.enabled_payment_methods)
          ? (cfg.enabled_payment_methods as Array<"INSTAPAY">)
          : ["INSTAPAY"],
        starter_price_egp: Number(starterPlan?.price_egp ?? 300),
        bank_name: typeof cfg.bank_name === "string" && cfg.bank_name ? cfg.bank_name : "InstaPay Egypt",
        instructions_en:
          typeof cfg.instructions_en === "string" && cfg.instructions_en
            ? cfg.instructions_en
            : DEFAULT_EN_INSTRUCTIONS,
        instructions_ar:
          typeof cfg.instructions_ar === "string" && cfg.instructions_ar
            ? cfg.instructions_ar
            : DEFAULT_AR_INSTRUCTIONS,
      }}
    />
  );
}
