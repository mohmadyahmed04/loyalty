"use client";

import * as React from "react";
import Link from "next/link";
import type { IScannerControls } from "@zxing/browser";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  Gift,
  History,
  KeyRound,
  LayoutDashboard,
  Loader2,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { MobileBottomNav } from "@/components/dashboard/mobile-bottom-nav";
import {
  createStaffRecoveryCodeAction,
  recordVisitAction,
  redeemRewardAction,
  reissueCustomerCardAction,
  resolveAccountByIdForStaffAction,
  resolveScannedCardAction,
  searchCustomersForStaffAction,
  type ResolvedLoyaltyAccountPayload,
} from "@/actions/scanner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { formatDateTime } from "@/lib/utils";

interface StaffScannerClientProps {
  locale: AppLocale;
  organizationName: string;
  role: "OWNER" | "STAFF";
  branches: Array<{ id: string; name: string }>;
  defaultBranchId: string | null;
}

export function StaffScannerClient({
  locale,
  organizationName,
  role,
  branches,
  defaultBranchId,
}: StaffScannerClientProps) {
  const isAr = locale === "ar";
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const controlsRef = React.useRef<IScannerControls | null>(null);

  const [cameraActive, setCameraActive] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [torchOn, setTorchOn] = React.useState(false);
  const [torchSupported, setTorchSupported] = React.useState(false);
  const [selectedBranchId, setSelectedBranchId] = React.useState<string>(
    defaultBranchId || branches[0]?.id || "",
  );

  const [manualQrInput, setManualQrInput] = React.useState("");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchResults, setSearchResults] = React.useState<
    Array<{
      customer_id: string;
      first_name: string;
      last_name: string | null;
      phone_masked: string;
      loyalty_account_id: string;
      program_name: string;
      current_stamps: number;
      required_stamps: number;
      available_rewards_count: number;
    }>
  >([]);

  const [resolving, setResolving] = React.useState(false);
  const [resolved, setResolved] = React.useState<ResolvedLoyaltyAccountPayload | null>(null);
  const [purchaseAmount, setPurchaseAmount] = React.useState("");
  const [stampsOverride, setStampsOverride] = React.useState<string>("");
  const [processingAction, setProcessingAction] = React.useState(false);
  const [actionSuccess, setActionSuccess] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [reissuedLink, setReissuedLink] = React.useState<string | null>(null);
  const [staffRecoveryCode, setStaffRecoveryCode] = React.useState<{
    code: string;
    expiresAt: string;
  } | null>(null);
  const [visitIdempotencyKey, setVisitIdempotencyKey] = React.useState<string>("");
  const [visitConfirmedInScan, setVisitConfirmedInScan] = React.useState(false);

  const scanLockRef = React.useRef(false);
  const visitSubmitLockRef = React.useRef(false);
  const redeemIdempotencyMapRef = React.useRef<Map<string, string>>(new Map());
  const redeemSubmitLockRef = React.useRef<Set<string>>(new Set());

  const initializeScanSession = React.useCallback((payload: ResolvedLoyaltyAccountPayload) => {
    setResolved(payload);
    setVisitIdempotencyKey(`visit:${payload.loyalty_account_id}:${crypto.randomUUID()}`);
    setVisitConfirmedInScan(false);
    setReissuedLink(null);
    setStaffRecoveryCode(null);
    redeemIdempotencyMapRef.current.clear();
  }, []);

  const stopCamera = React.useCallback(() => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    const stream = videoRef.current?.srcObject as MediaStream | null;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    }
    setTorchOn(false);
    setCameraActive(false);
  }, []);

  React.useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  async function handleQrResolved(qrText: string) {
    if (scanLockRef.current) return;
    scanLockRef.current = true;
    stopCamera();
    setResolving(true);
    setActionError(null);
    setActionSuccess(null);
    const res = await resolveScannedCardAction(qrText);
    setResolving(false);

    if (!res.ok) {
      scanLockRef.current = false;
      setActionError(res.error);
      return;
    }

    initializeScanSession(res.data);
  }

  async function startCamera() {
    scanLockRef.current = false;
    setCameraError(null);
    setActionError(null);
    if (!videoRef.current) return;

    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader();
      setCameraActive(true);
      const controls = await reader.decodeFromVideoDevice(
        undefined,
        videoRef.current,
        (result) => {
          if (result && !scanLockRef.current) {
            const text = result.getText();
            void handleQrResolved(text);
          }
        },
      );
      controlsRef.current = controls;
      const stream = videoRef.current?.srcObject as MediaStream | null;
      const track = stream?.getVideoTracks?.()[0];
      if (track && typeof track.getCapabilities === "function") {
        const caps = track.getCapabilities() as { torch?: boolean };
        setTorchSupported(Boolean(caps.torch));
      }
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? err.message
          : isAr
            ? "تعذر الوصول إلى الكاميرا. استخدم البحث اليدوي أدناه."
            : "Camera access unavailable. Use manual lookup or QR token input below.",
      );
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    const res = await searchCustomersForStaffAction(searchQuery);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    setSearchResults(res.results);
  }

  async function handleSelectCustomerAccount(loyaltyAccountId: string) {
    setResolving(true);
    setActionError(null);
    setActionSuccess(null);
    const res = await resolveAccountByIdForStaffAction(loyaltyAccountId);
    setResolving(false);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    scanLockRef.current = true;
    initializeScanSession(res.data);
  }

  async function handleRecordVisit() {
    if (!resolved || visitSubmitLockRef.current || visitConfirmedInScan) return;
    visitSubmitLockRef.current = true;
    setProcessingAction(true);
    setActionError(null);
    setActionSuccess(null);

    const idempotencyKey =
      visitIdempotencyKey || `visit:${resolved.loyalty_account_id}:${crypto.randomUUID()}`;
    if (!visitIdempotencyKey) {
      setVisitIdempotencyKey(idempotencyKey);
    }

    const parsedAmount = purchaseAmount.trim() ? Number(purchaseAmount) : null;
    const isPointsPerPurchase =
      resolved.rules.program_type === "POINTS" &&
      resolved.rules.points_earning_mode !== "FIXED_PER_VISIT";
    if (isPointsPerPurchase && (!parsedAmount || parsedAmount <= 0)) {
      setActionError(
        isAr
          ? "أدخل قيمة الفاتورة بالجنيه لحساب النقاط"
          : "Enter the purchase amount in EGP to calculate points",
      );
      visitSubmitLockRef.current = false;
      setProcessingAction(false);
      return;
    }

    const parsedOverride =
      role === "OWNER" && stampsOverride.trim() ? Number(stampsOverride) : null;

    try {
      const res = await recordVisitAction({
        loyaltyAccountId: resolved.loyalty_account_id,
        branchId: selectedBranchId || null,
        idempotencyKey,
        purchaseAmount: parsedAmount,
        stampsOverride: parsedOverride,
      });

      if (!res.ok) {
        setActionError(res.error);
        return;
      }

      const refreshed = await resolveAccountByIdForStaffAction(resolved.loyalty_account_id);
      if (refreshed.ok) {
        setResolved(refreshed.data);
      }

      setVisitConfirmedInScan(true);
      setPurchaseAmount("");
      setStampsOverride("");
      setActionSuccess(
        res.result.idempotent_replay
          ? isAr
            ? "تم تسجيل هذه الزيارة مسبقاً بالفعل (منع التكرار)."
            : "This scan visit was already recorded (duplicate prevented)."
          : res.result.rewards_earned_count > 0
            ? isAr
              ? `تم تسجيل الزيارة (+${res.result.stamps_added} ختم)! اكتملت البطاقة وفتحت ${res.result.rewards_earned_count} مكافأة جديدة.`
              : `Visit recorded (+${res.result.stamps_added} stamp)! Customer unlocked ${res.result.rewards_earned_count} new reward(s).`
            : isAr
              ? `تمت إضافة +${res.result.stamps_added} ختم. الرصيد الحالي ${res.result.current_stamps} / ${res.result.required_stamps}.`
              : `Added +${res.result.stamps_added} stamp(s). New balance: ${res.result.current_stamps} / ${res.result.required_stamps}.`,
      );
    } finally {
      visitSubmitLockRef.current = false;
      setProcessingAction(false);
    }
  }

  function handlePrepareAnotherVisit() {
    if (!resolved) return;
    setVisitIdempotencyKey(`visit:${resolved.loyalty_account_id}:${crypto.randomUUID()}`);
    setVisitConfirmedInScan(false);
    setActionError(null);
    setActionSuccess(null);
  }

  async function handleRedeemReward(rewardId: string) {
    if (!resolved || redeemSubmitLockRef.current.has(rewardId)) return;
    redeemSubmitLockRef.current.add(rewardId);
    setProcessingAction(true);
    setActionError(null);
    setActionSuccess(null);

    let idempotencyKey = redeemIdempotencyMapRef.current.get(rewardId);
    if (!idempotencyKey) {
      idempotencyKey = `redeem:${rewardId}:${crypto.randomUUID()}`;
      redeemIdempotencyMapRef.current.set(rewardId, idempotencyKey);
    }

    try {
      const res = await redeemRewardAction({
        rewardId,
        branchId: selectedBranchId || null,
        idempotencyKey,
      });

      if (!res.ok) {
        setActionError(res.error);
        return;
      }

      const refreshed = await resolveAccountByIdForStaffAction(resolved.loyalty_account_id);
      if (refreshed.ok) {
        setResolved(refreshed.data);
      }

      setActionSuccess(
        isAr
          ? `تم استبدال المكافأة: ${res.result.reward_title} (الرصيد المتبقي ${res.result.current_stamps} ختم)`
          : `Reward redeemed: ${res.result.reward_title} (Remaining balance: ${res.result.current_stamps})`,
      );
    } finally {
      redeemSubmitLockRef.current.delete(rewardId);
      setProcessingAction(false);
    }
  }

  async function handleReissueLink() {
    if (!resolved || processingAction) return;
    setProcessingAction(true);
    setActionError(null);
    const res = await reissueCustomerCardAction(resolved.loyalty_account_id);
    setProcessingAction(false);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    setReissuedLink(res.cardUrl);
  }

  async function handleCreateRecoveryCode() {
    if (!resolved || processingAction) return;
    setProcessingAction(true);
    setActionError(null);
    const res = await createStaffRecoveryCodeAction(resolved.loyalty_account_id);
    setProcessingAction(false);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    setStaffRecoveryCode({
      code: res.recoveryCode,
      expiresAt: res.expiresAt,
    });
  }

  async function toggleTorch() {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    const track = stream?.getVideoTracks?.()[0];
    if (!track || !torchSupported) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#F8F9FB]">
      {/* Mobile-first Scanner Header */}
      <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {role === "OWNER" && (
              <Link
                href="/merchant"
                aria-label={isAr ? "رجوع" : "Back"}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8F9FB] text-[#123E5C]"
              >
                {isAr ? <ArrowRight className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
              </Link>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#123E5C] truncate">
                {organizationName}
              </p>
              <h1 className="text-base font-bold text-[#142431]">
                {isAr ? "ماسح الكاشير" : "Staff Scanner"}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/merchant/scanner/history">
                <History className="h-4 w-4" />
                <span className="hidden sm:inline">{isAr ? "السجل" : "History"}</span>
              </Link>
            </Button>
            {role === "OWNER" && (
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/merchant">
                  <LayoutDashboard className="h-4 w-4" />
                  <span>{isAr ? "لوحة التاجر" : "Portal"}</span>
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8">
        {/* Branch selector */}
        {branches.length > 0 && (
          <Card className="p-4 flex items-center justify-between gap-3">
            <Label className="shrink-0">{isAr ? "الفرع الحالي" : "Active Branch"}</Label>
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-slate-900"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </Card>
        )}

        {actionError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-700 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
        )}

        {actionSuccess && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {/* Active Customer Account Card */}
        {resolved ? (
          <Card className="p-5 sm:p-6 space-y-5 border-indigo-200">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-indigo-600">{resolved.program_name}</p>
                <h2 className="text-xl font-bold text-slate-900">
                  {resolved.customer.first_name} {resolved.customer.last_name || ""}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <p className="text-xs text-slate-500 font-mono" dir="ltr">
                    {resolved.customer.phone_masked}
                  </p>
                  {resolved.card_code && (
                    <Badge variant="neutral" className="font-mono text-[10px]" dir="ltr">
                      {resolved.card_code}
                    </Badge>
                  )}
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  scanLockRef.current = false;
                  setResolved(null);
                  setVisitIdempotencyKey("");
                  setVisitConfirmedInScan(false);
                  setReissuedLink(null);
                  setStaffRecoveryCode(null);
                  setActionSuccess(null);
                  setActionError(null);
                }}
              >
                {isAr ? "مسح عميل آخر" : "Scan Next"}
              </Button>
            </div>

            {!resolved.subscription_operational && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                {isAr
                  ? "الاشتراك غير نشط حالياً. تسجيل الزيارات الجديدة متوقف بينما تظل البطاقة والمكافآت المكتسبة محفوظة."
                  : "Subscription inactive. Ordinary stamp earning is paused, while existing balances and earned rewards remain preserved."}
              </div>
            )}

            {/* Balance Readout */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 text-center">
                <p className="text-[11px] text-slate-500">{isAr ? "الأختام الحالية" : "Current Stamps"}</p>
                <p className="mt-0.5 text-xl font-bold text-slate-900">
                  {resolved.account.current_stamps} / {resolved.rules.required_stamps}
                </p>
              </div>
              <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 text-center">
                <p className="text-[11px] text-slate-500">{isAr ? "المتبقي للمكافأة" : "Remaining"}</p>
                <p className="mt-0.5 text-xl font-bold text-indigo-600">
                  {Math.max(0, resolved.rules.required_stamps - resolved.account.current_stamps)}
                </p>
              </div>
              <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 text-center">
                <p className="text-[11px] text-slate-500">{isAr ? "مكافآت متاحة" : "Rewards Ready"}</p>
                <p className="mt-0.5 text-xl font-bold text-emerald-600">
                  {resolved.available_rewards.length}
                </p>
              </div>
              <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 text-center">
                <p className="text-[11px] text-slate-500">{isAr ? "إجمالي الزيارات" : "Total Visits"}</p>
                <p className="mt-0.5 text-xl font-bold text-slate-900">
                  {resolved.account.total_visits}
                </p>
              </div>
            </div>

            {/* Record Visit Action */}
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {isAr ? "تسجيل زيارة مؤهلة" : "Record Qualifying Visit"}
                </h3>
                {resolved.rules.visit_cooldown_minutes && resolved.rules.visit_cooldown_minutes > 0 ? (
                  <span className="text-[11px] text-slate-500">
                    {isAr
                      ? `فاصل زمني: ${resolved.rules.visit_cooldown_minutes} دقيقة`
                      : `Cooldown: ${resolved.rules.visit_cooldown_minutes}m`}
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(resolved.rules.program_type === "POINTS" &&
                  resolved.rules.points_earning_mode !== "FIXED_PER_VISIT") ||
                (resolved.rules.minimum_purchase_amount &&
                  resolved.rules.minimum_purchase_amount > 0) ? (
                  <div className="space-y-1">
                    <Label>
                      {resolved.rules.program_type === "POINTS" &&
                      resolved.rules.points_earning_mode !== "FIXED_PER_VISIT"
                        ? isAr
                          ? `قيمة الفاتورة بالجنيه (${resolved.rules.points_per_unit ?? 1} نقطة لكل ${resolved.rules.egp_per_point ?? 10} ج.م)`
                          : `Purchase Amount EGP (${resolved.rules.points_per_unit ?? 1} pt / ${resolved.rules.egp_per_point ?? 10} EGP)`
                        : isAr
                          ? `قيمة الفاتورة (الحد الأدنى ${resolved.rules.minimum_purchase_amount})`
                          : `Purchase Amount (Min ${resolved.rules.minimum_purchase_amount})`}
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={purchaseAmount}
                      onChange={(e) => setPurchaseAmount(e.target.value)}
                      placeholder={
                        resolved.rules.minimum_purchase_amount
                          ? String(resolved.rules.minimum_purchase_amount)
                          : "100"
                      }
                    />
                  </div>
                ) : null}

                {role === "OWNER" && (
                  <div className="space-y-1">
                    <Label>{isAr ? "تعديل عدد الأختام (اختياري)" : "Stamp Override (Owner only)"}</Label>
                    <Input
                      type="number"
                      min={1}
                      max={10}
                      value={stampsOverride}
                      onChange={(e) => setStampsOverride(e.target.value)}
                      placeholder={`${resolved.rules.stamps_per_visit} (default)`}
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  className="flex-1"
                  onClick={handleRecordVisit}
                  disabled={processingAction || visitConfirmedInScan || !resolved.subscription_operational}
                >
                  {processingAction ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <PlusCircle className="h-4 w-4" />
                  )}
                  <span>
                    {visitConfirmedInScan
                      ? isAr
                        ? "تم تأكيد الزيارة لهذه القراءة"
                        : "Visit Confirmed"
                      : isAr
                        ? `تأكيد الزيارة (+${stampsOverride || resolved.rules.stamps_per_visit} ختم)`
                        : `Confirm Visit (+${stampsOverride || resolved.rules.stamps_per_visit} stamp${Number(stampsOverride || resolved.rules.stamps_per_visit) === 1 ? "" : "s"})`}
                  </span>
                </Button>
                {visitConfirmedInScan && (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={handlePrepareAnotherVisit}
                    disabled={processingAction}
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>{isAr ? "زيارة جديدة" : "New Visit"}</span>
                  </Button>
                )}
              </div>
            </div>

            {/* Available Rewards Redemption */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Gift className="h-4 w-4 text-emerald-600" />
                <span>{isAr ? "استبدال المكافآت المتاحة" : "Available Rewards"}</span>
              </h3>

              {resolved.available_rewards.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isAr ? "لا توجد مكافآت متاحة للاستبدال حالياً." : "No unredeemed rewards yet."}
                </p>
              ) : (
                <div className="space-y-2">
                  {resolved.available_rewards.map((rw) => (
                    <div
                      key={rw.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5"
                    >
                      <div>
                        <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5" />
                          {rw.reward_title}
                        </p>
                        <p className="text-[11px] text-emerald-800 mt-0.5">{rw.reward_description}</p>
                        {rw.stamps_cost && rw.stamps_cost > 0 ? (
                          <p className="text-[10px] text-emerald-700 mt-0.5">
                            {isAr
                              ? `يخصم ${rw.stamps_cost} ختم من الرصيد الحالي مع بقاء سجل الزيارات`
                              : `Deducts ${rw.stamps_cost} stamps while keeping lifetime visits`}
                          </p>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        onClick={() => handleRedeemReward(rw.id)}
                        disabled={processingAction}
                      >
                        {isAr ? "تأكيد الاستبدال" : "Redeem Now"}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Staff-Assisted Card Recovery & Link Rotation */}
            <div className="border-t border-zinc-200 pt-4 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs text-slate-500">
                  {isAr
                    ? "مساعدة العميل في استرجاع البطاقة (بعد التحقق من الهوية):"
                    : "Staff-assisted recovery (after verifying customer identity):"}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCreateRecoveryCode}
                    disabled={processingAction}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>{isAr ? "رمز استرجاع (١٥ دقيقة)" : "15m Recovery Code"}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleReissueLink}
                    disabled={processingAction}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>{isAr ? "تدوير الرابط" : "Rotate Link"}</span>
                  </Button>
                </div>
              </div>
              {staffRecoveryCode && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-950 space-y-0.5">
                  <p className="font-medium">
                    {isAr
                      ? "أعطِ هذا الرمز للعميل لإدخاله في شاشة الاسترجاع (صالح ١٥ دقيقة):"
                      : "Give this one-time code to the customer (valid 15 min):"}
                  </p>
                  <p className="font-mono text-sm font-bold tracking-wider select-all" dir="ltr">
                    {staffRecoveryCode.code}
                  </p>
                </div>
              )}
              {reissuedLink && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 text-[11px] text-indigo-950 font-mono break-all">
                  {reissuedLink}
                </div>
              )}
            </div>

            {/* Recent Ledger */}
            {resolved.recent_ledger.length > 0 && (
              <div className="border-t border-zinc-200 pt-4">
                <h3 className="text-xs font-semibold text-slate-700 mb-2">
                  {isAr ? "آخر المعاملات" : "Recent Account Ledger"}
                </h3>
                <div className="divide-y divide-zinc-100">
                  {resolved.recent_ledger.slice(0, 5).map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-2 text-xs">
                      <span className="font-medium text-slate-700">{item.entry_type}</span>
                      <span className="text-slate-500">
                        {item.stamps_delta !== 0
                          ? `${item.stamps_delta > 0 ? "+" : ""}${item.stamps_delta} • `
                          : ""}
                        {formatDateTime(item.created_at, locale)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        ) : (
          <>
            {/* Camera QR Scanner Card */}
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    {isAr ? "مسح رمز QR للعميل" : "Scan Customer QR Code"}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isAr
                      ? "وجّه الكاميرا نحو رمز بطاقة العميل."
                      : "Point your device camera at the customer's digital card QR."}
                  </p>
                </div>
                {cameraActive ? (
                  <Button type="button" variant="outline" size="sm" onClick={stopCamera}>
                    <CameraOff className="h-4 w-4" />
                    <span>{isAr ? "إيقاف" : "Stop"}</span>
                  </Button>
                ) : (
                  <Button type="button" variant="primary" size="sm" onClick={startCamera}>
                    <Camera className="h-4 w-4" />
                    <span>{isAr ? "تشغيل الكاميرا" : "Start Camera"}</span>
                  </Button>
                )}
              </div>

              {cameraError && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  {cameraError}
                </div>
              )}

              <div className="relative overflow-hidden rounded-2xl bg-slate-950 aspect-[4/3] sm:aspect-video flex items-center justify-center">
                <video
                  ref={videoRef}
                  className={`h-full w-full object-cover ${cameraActive ? "block" : "hidden"}`}
                  muted
                  playsInline
                />
                {cameraActive && (
                  <>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <div className="h-48 w-48 rounded-2xl border-2 border-[#E4AD45] shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
                      <span className="mt-4 rounded-full bg-slate-950/80 px-3.5 py-1 text-xs font-semibold text-white">
                        {isAr ? "وجّه الكاميرا لكود العميل" : "Point camera at customer QR code"}
                      </span>
                    </div>
                    {torchSupported && (
                      <button
                        type="button"
                        onClick={toggleTorch}
                        aria-label={isAr ? "تشغيل الفلاش" : "Toggle flashlight"}
                        className={`absolute top-3 end-3 flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                          torchOn
                            ? "border-[#E4AD45] bg-[#E4AD45] text-[#142431]"
                            : "border-white/30 bg-slate-900/70 text-white"
                        }`}
                      >
                        <Flashlight className="h-4 w-4" />
                      </button>
                    )}
                  </>
                )}
                {!cameraActive && (
                  <div className="text-center text-slate-400 p-6 space-y-2">
                    <Camera className="h-8 w-8 mx-auto opacity-60" />
                    <p className="text-xs">
                      {isAr
                        ? "اضغط على «تشغيل الكاميرا» لبدء المسح"
                        : "Tap Start Camera to scan with ZXing"}
                    </p>
                  </div>
                )}
              </div>

              {/* Manual QR Token Input fallback */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (manualQrInput.trim()) void handleQrResolved(manualQrInput);
                }}
                className="flex gap-2"
              >
                <Input
                  value={manualQrInput}
                  onChange={(e) => setManualQrInput(e.target.value)}
                  placeholder={isAr ? "أو الصق رمز QR يدوياً (ls1....)" : "Or paste QR token payload (ls1....)"}
                  className="font-mono text-xs"
                />
                <Button type="submit" variant="outline" disabled={resolving}>
                  {resolving ? <Loader2 className="h-4 w-4 animate-spin" /> : isAr ? "تحقق" : "Lookup"}
                </Button>
              </form>
            </Card>

            {/* Bounded Manual Customer Lookup */}
            <Card id="lookup" className="p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {isAr ? "بحث يدوي عن عميل" : "Manual Customer Lookup"}
                </h2>
                <p className="text-xs text-slate-500">
                  {isAr
                    ? "ابحث بالاسم أو جزء من رقم الهاتف (حد أقصى ١٠ نتائج)."
                    : "Search by customer name or phone digits (bounded to top 10 matches)."}
                </p>
              </div>

              <form onSubmit={handleSearch} className="flex gap-2">
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isAr ? "الاسم أو آخر أرقام الهاتف..." : "Name or phone digits..."}
                />
                <Button type="submit" variant="default">
                  <Search className="h-4 w-4" />
                  <span>{isAr ? "بحث" : "Find"}</span>
                </Button>
              </form>

              {searchResults.length > 0 && (
                <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                  {searchResults.map((row) => (
                    <button
                      key={row.loyalty_account_id}
                      type="button"
                      onClick={() => handleSelectCustomerAccount(row.loyalty_account_id)}
                      className="flex w-full items-center justify-between p-3 text-start hover:bg-zinc-50 cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {row.first_name} {row.last_name || ""}
                        </p>
                        <p className="text-xs text-slate-500">
                          <span dir="ltr" className="font-mono">{row.phone_masked}</span> •{" "}
                          {row.program_name}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="neutral">
                          {row.current_stamps} / {row.required_stamps}
                        </Badge>
                        {row.available_rewards_count > 0 && (
                          <Badge variant="success">{row.available_rewards_count} ★</Badge>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          </>
        )}
      </main>
      <MobileBottomNav locale={locale} role={role} hide={cameraActive} />
    </div>
  );
}
