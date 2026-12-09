"use client";

import * as React from "react";
import Link from "next/link";
import {
  BarChart3,
  CheckCircle2,
  Gift,
  QrCode,
  RotateCcw,
  ScanLine,
  Smartphone,
  UserPlus,
} from "lucide-react";
import { trackFunnelClient } from "@/lib/analytics/funnel-client";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export function InteractiveProductDemo() {
  const [step, setStep] = React.useState<1 | 2 | 3 | 4>(1);
  const [customerName, setCustomerName] = React.useState("أحمد محمود");
  const [customerPhone, setCustomerPhone] = React.useState("01012345678");
  const [visits, setVisits] = React.useState(0);
  const [lifetimeVisits, setLifetimeVisits] = React.useState(0);
  const [rewardsAvailable, setRewardsAvailable] = React.useState(0);
  const [rewardsRedeemed, setRewardsRedeemed] = React.useState(0);
  const requiredVisits = 4;
  const startedRef = React.useRef(false);

  function markStarted() {
    if (!startedRef.current) {
      startedRef.current = true;
      trackFunnelClient("demo_started");
    }
  }

  function handleDemoRegister(e: React.FormEvent) {
    e.preventDefault();
    markStarted();
    setStep(2);
  }

  function handleDemoScanVisit() {
    markStarted();
    const next = visits + 1;
    setLifetimeVisits((v) => v + 1);
    if (next >= requiredVisits) {
      setVisits(0);
      setRewardsAvailable((r) => r + 1);
      setStep(3);
    } else {
      setVisits(next);
    }
  }

  function handleDemoRedeem() {
    if (rewardsAvailable <= 0) return;
    setRewardsAvailable((r) => r - 1);
    setRewardsRedeemed((r) => r + 1);
    setStep(4);
    trackFunnelClient("demo_completed");
  }

  function resetDemo() {
    setStep(1);
    setVisits(0);
    setLifetimeVisits(0);
    setRewardsAvailable(0);
    setRewardsRedeemed(0);
  }

  return (
    <Card className="p-6 sm:p-8 space-y-6 border-zinc-200/90 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
        <div>
          <Badge variant="indigo">محاكاة تفاعلية — بيانات تجريبية (Demo)</Badge>
          <h3 className="mt-2 text-xl font-bold text-slate-900">
            جرّب رحلة العميل والكاشير خطوة بخطوة
          </h3>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={resetDemo}>
          <RotateCcw className="h-3.5 w-3.5" />
          <span>إعادة التجربة</span>
        </Button>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        {[
          { n: 1, title: "١. تسجيل العميل", icon: UserPlus },
          { n: 2, title: "٢. بطاقة العميل ومسح الموظف", icon: ScanLine },
          { n: 3, title: "٣. فتح واستبدال المكافأة", icon: Gift },
          { n: 4, title: "٤. تحليلات التاجر", icon: BarChart3 },
        ].map((item) => {
          const Icon = item.icon;
          const active = step === item.n;
          const passed = step > item.n;
          return (
            <button
              key={item.n}
              type="button"
              onClick={() => {
                markStarted();
                setStep(item.n as 1 | 2 | 3 | 4);
              }}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start font-semibold transition cursor-pointer ${
                active
                  ? "border-indigo-600 bg-indigo-50 text-indigo-900"
                  : passed
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                    : "border-zinc-200 bg-zinc-50 text-slate-600"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.title}</span>
            </button>
          );
        })}
      </div>

      {step === 1 && (
        <form onSubmit={handleDemoRegister} className="grid grid-cols-1 gap-4 md:grid-cols-2 items-end">
          <div className="space-y-1.5">
            <Label>اسم العميل (محاكاة)</Label>
            <Input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>رقم الموبايل (محاكاة)</Label>
            <Input
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              dir="ltr"
              required
            />
          </div>
          <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500">
              العميل يمسح QR المحل فيسجل بياناته في ١٠ ثوانٍ بدون تحميل أي تطبيق.
            </p>
            <Button type="submit" variant="primary">
              <Smartphone className="h-4 w-4" />
              <span>إصدار البطاقة التجريبية</span>
            </Button>
          </div>
        </form>
      )}

      {(step === 2 || step === 3) && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Customer View */}
          <div className="rounded-2xl border border-zinc-200 bg-[#FAF7F2] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-amber-800">بطاقة العميل على الموبايل</p>
                <p className="text-base font-bold text-slate-900">{customerName}</p>
              </div>
              <Badge variant="neutral">
                {visits} / {requiredVisits} أختام
              </Badge>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {Array.from({ length: requiredVisits }).map((_, idx) => {
                const filled = idx < visits;
                return (
                  <div
                    key={idx}
                    className={`h-11 rounded-full flex items-center justify-center text-xs font-bold border ${
                      filled
                        ? "bg-amber-800 text-white border-amber-800"
                        : "bg-white text-slate-400 border-dashed border-amber-800/40"
                    }`}
                  >
                    {filled ? "✓" : idx + 1}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-xl bg-white p-3 border border-zinc-200 text-xs">
              <div className="flex items-center gap-2">
                <QrCode className="h-5 w-5 text-slate-800" />
                <span>QR العميل الدائم</span>
              </div>
              <span className="font-mono text-slate-500">DEMO-{customerPhone.slice(-4)}</span>
            </div>
          </div>

          {/* Staff Scanner Simulation */}
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-2">
              <p className="text-xs font-bold text-indigo-900">شاشة الكاشير / الموظف (Demo)</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                عندما يعود العميل، يمسح الموظف رمز الـ QR من أي موبايل لتسجيل الزيارة ومنع التكرار بالخطأ.
              </p>
            </div>

            <div className="space-y-2.5">
              <Button type="button" variant="primary" className="w-full" onClick={handleDemoScanVisit}>
                <ScanLine className="h-4 w-4" />
                <span>تسجيل زيارة الآن (+١ ختم)</span>
              </Button>

              {rewardsAvailable > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full border-emerald-500 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  onClick={handleDemoRedeem}
                >
                  <Gift className="h-4 w-4" />
                  <span>استبدال المكافأة المتاحة ({rewardsAvailable})</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>
              ممتاز! تم استبدال المكافأة مع بقاء سجل الزيارات الكلي محفوظاً (بيانات تجريبية).
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-4 bg-zinc-50">
              <p className="text-xs text-slate-500">إجمالي الزيارات (تجريبي)</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{lifetimeVisits}</p>
            </Card>
            <Card className="p-4 bg-zinc-50">
              <p className="text-xs text-slate-500">المكافآت المستبدلة (تجريبي)</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{rewardsRedeemed}</p>
            </Card>
            <Card className="p-4 bg-zinc-50">
              <p className="text-xs text-slate-500">العميل المسجل (تجريبي)</p>
              <p className="text-base font-bold text-slate-900 mt-2">{customerName}</p>
            </Card>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-slate-500">
              جميع الأرقام أعلاه بيانات تجريبية للمعاينة فقط ولا تُسجّل في قاعدة البيانات الفعلية.
            </span>
            <Button
              asChild
              variant="primary"
              onClick={() => trackFunnelClient("checkout_started", { source: "product_demo" })}
            >
              <Link href="/signup?plan=starter&from=demo">فعّل حساب محلك بـ ٣٠٠ جنيه/شهر</Link>
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
