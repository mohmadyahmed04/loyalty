import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { sha256Hex } from "@/lib/security/tokens";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default async function AcceptInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [{ token }, locale, auth] = await Promise.all([
    params,
    getRequestLocale(),
    getAuthContext(),
  ]);
  const isAr = locale === "ar";

  if (!auth) {
    redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  }

  const supabase = await createSupabaseServerClient();
  const digest = sha256Hex(token);
  const { data, error } = await supabase.rpc("accept_staff_invitation", {
    p_token_digest: digest,
  });

  if (!error && data) {
    redirect("/merchant/scanner");
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] px-4">
      <Card className="w-full max-w-md p-6 text-center space-y-4">
        <h1 className="text-lg font-bold text-slate-900">
          {isAr ? "تعذر قبول الدعوة" : "Could not accept staff invitation"}
        </h1>
        <p className="text-sm text-slate-600">
          {error?.message?.includes("INVITATION_EMAIL_MISMATCH")
            ? isAr
              ? "البريد الإلكتروني المسجل حالياً لا يطابق البريد المدعو."
              : "Your signed-in email does not match the email on this invitation."
            : isAr
              ? "قد تكون الدعوة منتهية الصلاحية أو مستخدمة مسبقاً."
              : "This invitation link is invalid, expired, or has already been used."}
        </p>
        <Button asChild variant="primary">
          <Link href="/merchant">{isAr ? "العودة" : "Go to App"}</Link>
        </Button>
      </Card>
    </div>
  );
}
