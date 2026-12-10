"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  Archive,
  Check,
  Copy,
  Download,
  ExternalLink,
  Palette,
  PauseCircle,
  PlayCircle,
  Plus,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import type { CardDesignConfig, LoyaltyOfferConfig, ProgramStatus } from "@/lib/loyalty/types";
import { duplicateProgramDraftAction, setProgramStatusAction } from "@/actions/merchant";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";

interface ProgramItem {
  id: string;
  name: string;
  status: ProgramStatus;
  public_slug: string | null;
  draft_design_config: CardDesignConfig;
  draft_offer_config: LoyaltyOfferConfig;
  updated_at: string;
}

export function MyCardsClient({
  locale,
  appBaseUrl,
  programs,
  canCreateProgram = true,
  maxLoyaltyPrograms = 1,
  activeProgramsCount = 0,
  subscriptionOperational = true,
}: {
  locale: AppLocale;
  appBaseUrl: string;
  programs: ProgramItem[];
  canCreateProgram?: boolean;
  maxLoyaltyPrograms?: number;
  activeProgramsCount?: number;
  subscriptionOperational?: boolean;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function copyUrl(id: string, slug: string) {
    await navigator.clipboard.writeText(`${appBaseUrl}/join/${slug}`);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function downloadQr(slug: string, format: "png" | "svg") {
    const url = `${appBaseUrl}/join/${slug}`;
    if (format === "png") {
      const dataUrl = await QRCode.toDataURL(url, { width: 1024, margin: 2 });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${slug}-qr.png`;
      a.click();
    } else {
      const svg = await QRCode.toString(url, { type: "svg", margin: 2 });
      const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = `${slug}-qr.svg`;
      a.click();
      URL.revokeObjectURL(objUrl);
    }
  }

  async function changeStatus(id: string, status: "PUBLISHED" | "PAUSED" | "ARCHIVED") {
    setBusyId(id);
    setError(null);
    const res = await setProgramStatusAction(id, status);
    setBusyId(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  async function duplicateDraft(id: string) {
    setBusyId(id);
    setError(null);
    const res = await duplicateProgramDraftAction(id);
    setBusyId(null);
    if (res.ok) {
      router.push(`/merchant/cards/${res.programId}/editor`);
    } else {
      setError(res.error);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAr ? "بطاقاتي" : "My Loyalty Cards"}
          </h1>
          <p className="text-sm text-slate-500">
            {isAr
              ? `البرامج المستخدمة: ${activeProgramsCount} / ${maxLoyaltyPrograms} وفقاً لباقتك.`
              : `Using ${activeProgramsCount} of ${maxLoyaltyPrograms} allowed loyalty program(s) on your plan.`}
          </p>
        </div>

        {canCreateProgram ? (
          <Button asChild variant="primary">
            <Link href="/merchant/cards/new">
              <Plus className="h-4 w-4" />
              <span>{isAr ? "إنشاء بطاقة جديدة" : "Create New Draft"}</span>
            </Link>
          </Button>
        ) : (
          <Button asChild variant="outline">
            <Link href="/merchant/subscription">
              <span>
                {!subscriptionOperational
                  ? isAr
                    ? "تجديد الاشتراك للمتابعة"
                    : "Renew Subscription"
                  : isAr
                    ? `تم الوصول للحد الأقصى (${activeProgramsCount}/${maxLoyaltyPrograms})`
                    : `Plan Limit Reached (${activeProgramsCount}/${maxLoyaltyPrograms})`}
              </span>
            </Link>
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {programs.length === 0 ? (
        <Card className="p-10 text-center space-y-4">
          <p className="text-sm text-slate-600">
            {isAr ? "لم تقم بإنشاء أي بطاقة ولاء بعد." : "No loyalty cards created yet."}
          </p>
          {canCreateProgram && (
            <Button asChild variant="primary">
              <Link href="/merchant/cards/new">
                {isAr ? "ابدأ من قالب جاهز" : "Choose a Template"}
              </Link>
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {programs.map((program) => {
            const joinUrl = program.public_slug ? `${appBaseUrl}/join/${program.public_slug}` : null;
            return (
              <Card key={program.id} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">{program.name}</h2>
                      {joinUrl && (
                        <p className="text-xs text-slate-500 font-mono truncate max-w-xs">
                          /join/{program.public_slug}
                        </p>
                      )}
                    </div>
                    <Badge
                      variant={
                        program.status === "PUBLISHED"
                          ? "success"
                          : program.status === "PAUSED"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {program.status}
                    </Badge>
                  </div>

                  <LoyaltyCardPreview
                    design={program.draft_design_config}
                    offer={program.draft_offer_config}
                    filledStamps={Math.floor(program.draft_offer_config.requiredVisits / 2)}
                    compact
                    locale={locale}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3">
                  <Button asChild variant="primary" size="sm">
                    <Link href={`/merchant/cards/${program.id}/editor`}>
                      <Palette className="h-3.5 w-3.5" />
                      <span>{isAr ? "تعديل التصميم" : "Edit Design"}</span>
                    </Link>
                  </Button>

                  <Button asChild variant="outline" size="sm">
                    <Link href="/merchant/qr-studio">
                      <span>{isAr ? "استوديو QR الذكي" : "Smart QR Studio"}</span>
                    </Link>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyId === program.id || !canCreateProgram}
                    onClick={() => duplicateDraft(program.id)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{isAr ? "نسخ" : "Duplicate"}</span>
                  </Button>

                  {program.status === "PUBLISHED" && program.public_slug && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => copyUrl(program.id, program.public_slug!)}
                      >
                        {copiedId === program.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedId === program.id ? (isAr ? "نُسخ" : "Copied") : isAr ? "الرابط" : "Copy Link"}</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => downloadQr(program.public_slug!, "png")}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>PNG</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => downloadQr(program.public_slug!, "svg")}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>SVG</span>
                      </Button>

                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/join/${program.public_slug}`} target="_blank">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busyId === program.id}
                        onClick={() => changeStatus(program.id, "PAUSED")}
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        <span>{isAr ? "إيقاف مؤقت" : "Pause"}</span>
                      </Button>
                    </>
                  )}

                  {program.status === "PAUSED" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyId === program.id}
                      onClick={() => changeStatus(program.id, "PUBLISHED")}
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      <span>{isAr ? "استئناف" : "Resume"}</span>
                    </Button>
                  )}

                  {program.status !== "ARCHIVED" && program.status !== "DRAFT" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busyId === program.id}
                      onClick={() => changeStatus(program.id, "ARCHIVED")}
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{isAr ? "أرشفة" : "Archive"}</span>
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
