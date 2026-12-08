import type { Metadata } from "next";
import { getAuthContext } from "@/lib/auth/session";
import { getDictionary } from "@/lib/i18n/server";
import { SiteHeader } from "@/components/layout/site-header";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "سياسة الخصوصية | RECALL",
  description: "سياسة الخصوصية وحماية بيانات التجار والعملاء في منصة RECALL.",
};

export default async function PrivacyPage() {
  const [{ locale }, auth] = await Promise.all([getDictionary(), getAuthContext()]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA]" dir="rtl">
      <SiteHeader locale={locale} auth={auth} />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Card className="p-6 sm:p-8 space-y-4 text-sm text-slate-700 leading-relaxed">
          <h1 className="text-2xl font-bold text-slate-900">سياسة الخصوصية وحماية البيانات</h1>
          <p>
            تحفظ منصة RECALL بيانات التجار وعملائهم داخل قاعدة بيانات معزولة لكل متجر، ولا يتم بيع أو مشاركة أرقام هواتف العملاء أو بياناتهم مع أي طرف ثالث.
          </p>
          <p>
            يُسجّل العميل بموافقته الصريحة لحفظ بطاقته، وتُستخدم ملفات تعريف الارتباط الآمنة (HttpOnly) للحفاظ على جلسته دون الحاجة لتطبيق إضافي.
          </p>
          <p>
            إيصالات الدفع المرفوعة عبر InstaPay تُحفظ في مساحة تخزين خاصة لا يطّلع عليها إلا مدير المنصة للتحقق من التحويل.
          </p>
          <p className="text-xs text-slate-500 pt-2">
            للاستفسار أو طلب حذف البيانات: mohmadyahmed04@gmail.com
          </p>
        </Card>
      </main>
    </div>
  );
}
