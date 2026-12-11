"use client";

import * as React from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  LayoutDashboard,
  Printer,
  ScanLine,
  Sparkles,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { recordCardActivationEventAction } from "@/actions/activation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface PublishSuccessViewProps {
  locale?: AppLocale;
  businessName: string;
  programName: string;
  rewardTitle: string;
  enrollmentUrl: string;
  publicSlug: string;
  versionNumber: number;
  logoUrl?: string | null;
  accentColor?: string;
}

export function PublishSuccessView({
  locale = "en",
  businessName,
  programName,
  rewardTitle,
  enrollmentUrl,
  publicSlug,
  versionNumber,
  logoUrl,
  accentColor = "#4F46E5",
}: PublishSuccessViewProps) {
  const isAr = locale === "ar";
  const [qrPngUrl, setQrPngUrl] = React.useState<string>("");
  const [qrSvg, setQrSvg] = React.useState<string>("");
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    async function gen() {
      const [png, svg] = await Promise.all([
        QRCode.toDataURL(enrollmentUrl, {
          width: 1024,
          margin: 2,
          color: { dark: "#0F172A", light: "#FFFFFF" },
        }),
        QRCode.toString(enrollmentUrl, {
          type: "svg",
          margin: 2,
          color: { dark: "#0F172A", light: "#FFFFFF" },
        }),
      ]);
      if (active) {
        setQrPngUrl(png);
        setQrSvg(svg);
        void recordCardActivationEventAction("ENROLLMENT_QR_GENERATED", {
          enrollmentUrl,
        });
      }
    }
    void gen();
    return () => {
      active = false;
    };
  }, [enrollmentUrl]);

  async function copyLink() {
    await navigator.clipboard.writeText(enrollmentUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const safeFileSlug =
    publicSlug ||
    programName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
    "recall-loyalty";

  async function downloadPng() {
    if (!qrPngUrl) return;
    const { downloadOrShareBlob } = await import("@/lib/qr/poster-renderer");
    const res = await fetch(qrPngUrl);
    const blob = await res.blob();
    await downloadOrShareBlob(blob, `${safeFileSlug}-qr.png`, businessName);
  }

  async function downloadSvg() {
    if (!qrSvg) return;
    const { downloadOrShareBlob } = await import("@/lib/qr/poster-renderer");
    const blob = new Blob([qrSvg], { type: "image/svg+xml;charset=utf-8" });
    await downloadOrShareBlob(blob, `${safeFileSlug}-qr.svg`, businessName);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Celebration header */}
      <Card className="p-6 sm:p-8 no-print border-emerald-200 bg-gradient-to-br from-emerald-50/60 to-white">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
              <Sparkles className="h-3.5 w-3.5" />
              {isAr ? `تم نشر الإصدار رقم ${versionNumber}` : `Published • Version ${versionNumber}`}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {isAr ? "بطاقة الولاء جاهزة للعملاء!" : "Your loyalty program is live!"}
            </h1>
            <p className="text-sm text-slate-600">
              {isAr
                ? "شارك رابط التسجيل أو اطبع رمز QR على الكاشير لبدء استقبال العملاء فوراً."
                : "Share your enrollment link or display the QR code at your counter to enroll customers immediately."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={enrollmentUrl} target="_blank">
                <ExternalLink className="h-4 w-4" />
                {isAr ? "فتح صفحة التسجيل" : "Open Enrollment Page"}
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/merchant/scanner">
                <ScanLine className="h-4 w-4" />
                {isAr ? "فتح الماسح" : "Open Scanner"}
              </Link>
            </Button>
            <Button asChild variant="primary" size="sm">
              <Link href="/merchant">
                <LayoutDashboard className="h-4 w-4" />
                {isAr ? "لوحة التاجر" : "Go to Portal"}
              </Link>
            </Button>
          </div>
        </div>

        {/* Share URL Box */}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 font-mono text-xs text-slate-700 truncate">
            {enrollmentUrl}
          </div>
          <Button type="button" variant="default" size="default" onClick={copyLink}>
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copied ? (isAr ? "تم النسخ" : "Copied") : isAr ? "نسخ الرابط" : "Copy Link"}
          </Button>
        </div>

        {/* Download Actions */}
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Button type="button" variant="outline" size="sm" onClick={downloadPng} disabled={!qrPngUrl}>
            <Download className="h-4 w-4" />
            {isAr ? "تحميل QR بصيغة PNG" : "Download QR as PNG"}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={downloadSvg} disabled={!qrSvg}>
            <Download className="h-4 w-4" />
            {isAr ? "تحميل QR بصيغة SVG" : "Download QR as SVG"}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            {isAr ? "طباعة ملصق الكاشير" : "Printable Counter Display"}
          </Button>
        </div>
      </Card>

      {/* Printable Counter Display Stand */}
      <Card className="print-only-card mx-auto max-w-md p-8 text-center shadow-lg">
        <div className="flex flex-col items-center space-y-4">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={businessName}
              className="h-14 w-14 rounded-2xl object-cover border border-zinc-200"
            />
          ) : (
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl text-lg font-bold text-white"
              style={{ backgroundColor: accentColor }}
            >
              {businessName.slice(0, 2).toUpperCase()}
            </div>
          )}

          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
              {businessName}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">{programName}</h2>
            <p className="mt-1 text-sm font-medium text-indigo-600">{rewardTitle}</p>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            {qrPngUrl ? (
              <img src={qrPngUrl} alt="Enrollment QR Code" className="h-56 w-56 object-contain" />
            ) : (
              <div className="h-56 w-56 animate-pulse rounded-xl bg-zinc-100" />
            )}
          </div>

          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-800">
              {isAr ? "امسح الرمز للحصول على بطاقتك الرقمية" : "Scan to join & collect stamps"}
            </p>
            <p className="text-xs text-slate-500">
              {isAr ? "لا حاجة لتحميل أي تطبيق" : "No app download required • Instant web card"}
            </p>
          </div>

          <p className="font-mono text-[11px] text-slate-400 break-all">{enrollmentUrl}</p>
        </div>
      </Card>
    </div>
  );
}
