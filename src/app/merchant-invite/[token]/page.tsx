import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLocale } from "@/lib/i18n/server";
import { sha256Hex } from "@/lib/security/tokens";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MerchantInviteClient } from "@/components/public/merchant-invite-client";

export const dynamic = "force-dynamic";

export default async function AcceptMerchantInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [{ token }, locale] = await Promise.all([params, getRequestLocale()]);
  const isAr = locale === "ar";

  const admin = createSupabaseAdminClient();
  const { data } = await admin.rpc("get_merchant_invitation_preview", {
    p_token_digest: sha256Hex(token),
  });

  const invitation = data as {
    invitation_id: string;
    email: string;
    status: string;
    expires_at: string;
    business_name: string;
    owner_name: string;
    plan_name: string;
    plan_code: string;
    email_has_existing_account: boolean;
  } | null;

  if (!invitation) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] px-4">
        <Card className="w-full max-w-md p-6 text-center space-y-4">
          <h1 className="text-lg font-bold text-slate-900">
            {isAr ? "رابط الدعوة غير صالح" : "Invalid Merchant Invitation"}
          </h1>
          <p className="text-xs text-slate-600">
            {isAr
              ? "تحقق من الرابط المرسل إليك أو قدّم طلباً جديداً للاشتراك."
              : "Please check your invitation link or apply for merchant access."}
          </p>
          <Button asChild variant="primary">
            <Link href="/apply">{isAr ? "التقديم للاشتراك" : "Apply Now"}</Link>
          </Button>
        </Card>
      </div>
    );
  }

  if (invitation.status === "ACCEPTED") {
    redirect("/login");
  }

  if (invitation.status !== "PENDING") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] px-4">
        <Card className="w-full max-w-md p-6 text-center space-y-4">
          <h1 className="text-lg font-bold text-slate-900">
            {isAr ? "انتهت صلاحية رابط الدعوة" : "Invitation Expired or Revoked"}
          </h1>
          <p className="text-xs text-slate-600">
            {isAr
              ? "يرجى التواصل مع إدارة المنصة لإعادة إصدار رابط التفعيل."
              : "Contact a platform administrator to reissue your activation link."}
          </p>
          <Button asChild variant="outline">
            <Link href="/login">{isAr ? "تسجيل الدخول" : "Sign In"}</Link>
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <MerchantInviteClient
      locale={locale}
      token={token}
      email={invitation.email}
      ownerName={invitation.owner_name}
      businessName={invitation.business_name}
      planName={invitation.plan_name}
      planNameAr={invitation.plan_name}
    />
  );
}
