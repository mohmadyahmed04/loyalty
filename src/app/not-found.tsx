import Link from "next/link";
import { RecallLogo } from "@/components/brand/recall-logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--background)] px-4 py-16">
      <Card className="w-full max-w-md p-8 text-center space-y-5">
        <div className="flex justify-center">
          <RecallLogo variant="vertical" theme="light" size="md" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#E4AD45]">404</p>
          <h1 className="text-xl font-bold text-[#142431]">الصفحة غير موجودة</h1>
          <p className="text-sm text-[#64748B]">
            الرابط الذي تبحث عنه غير متاح أو تم نقله. يمكنك العودة للصفحة الرئيسية.
          </p>
        </div>
        <div className="flex justify-center gap-3 pt-1">
          <Button asChild variant="primary">
            <Link href="/">العودة للرئيسية</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/login">تسجيل الدخول</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
