import type { Metadata } from "next";
import { getAuthContext } from "@/lib/auth/session";
import { getDictionary } from "@/lib/i18n/server";
import { SiteHeader } from "@/components/layout/site-header";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "الشروط والأحكام وسياسة الإلغاء | RECALL",
  description: "شروط الاشتراك الشهري وسياسة الإلغاء والمراجعة اليدوية للمدفوعات في RECALL.",
};

export default async function TermsPage() {
  const [{ locale }, auth] = await Promise.all([getDictionary(), getAuthContext()]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA]" dir="rtl">
      <SiteHeader locale={locale} auth={auth} />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Card className="p-6 sm:p-8 space-y-4 text-sm text-slate-700 leading-relaxed">
          <h1 className="text-2xl font-bold text-slate-900">الشروط والأحكام وسياسة الإلغاء</h1>
          <p>
            <strong>الاشتراك الشهري:</strong> قيمة الباقة الأساسية (Starter) ٣٠٠ جنيه مصري لكل شهر ميلادي، وتشمل برنامج ولاء واحد مع عدد غير محدود من بطاقات العملاء.
          </p>
          <p>
            <strong>مراجعة الدفع:</strong> يتم الدفع عبر InstaPay إلى رقم 01122380962، وتتم مراجعة كل تحويل يدوياً من قِبل مدير المنصة قبل تفعيل الحساب.
          </p>
          <p>
            <strong>الإلغاء وانتهاء الاشتراك:</strong> يمكنك التوقف عن التجديد في أي وقت بدون التزامات طويلة الأجل. عند انتهاء الاشتراك تتوقف إضافة الزيارات والمكافآت مؤقتاً مع الاحتفاظ الكامل ببيانات عملائك لحين التجديد.
          </p>
          <p>
            <strong>سياسة الاسترداد:</strong> نظراً لاعتماد التفعيل على المراجعة اليدوية لكل تحويل، تُعالج طلبات الاسترداد أو التحويلات الخاطئة بالتواصل المباشر مع الدعم الفني على mohmadyahmed04@gmail.com.
          </p>
        </Card>
      </main>
    </div>
  );
}
