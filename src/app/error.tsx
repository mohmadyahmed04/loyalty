"use client";

import Link from "next/link";
import { RecallLogo } from "@/components/brand/recall-logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--background)] px-4 py-16">
      <Card className="w-full max-w-md p-8 text-center space-y-5">
        <div className="flex justify-center">
          <RecallLogo variant="horizontal" theme="light" size="md" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-[#142431]">حدث خطأ غير متوقع</h1>
          <p className="text-sm text-[#64748B]">
            نعتذر عن هذا الخلل المؤقت. يرجى إعادة المحاولة أو العودة للرئيسية.
          </p>
        </div>
        <div className="flex justify-center gap-3 pt-1">
          <Button type="button" variant="primary" onClick={reset}>
            إعادة المحاولة
          </Button>
          <Button asChild variant="outline">
            <Link href="/">الرئيسية</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
