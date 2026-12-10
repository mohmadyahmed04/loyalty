"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Users,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import {
  buildThirtyDayPlaybook,
  CS_PIPELINE_STAGES,
  CS_STAGE_LABELS,
  EGYPTIAN_ARABIC_TEMPLATES,
  type CsCapacityMetrics,
  type CsPipelineStage,
} from "@/lib/retention/cs-playbook";
import type {
  CsInteractionLogRow,
  CsMerchantProfileView,
  CsOverviewMetrics,
  CsQueueItem,
} from "@/lib/retention/cs-server";
import {
  csLogInteractionAction,
  csManageTaskAction,
  csRecordMerchantFeedbackAction,
  csUpdateMerchantProfileAction,
} from "@/actions/admin-cs";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/utils";

interface CustomerSuccessClientProps {
  locale: AppLocale;
  evaluatedAt: string;
  overview: CsOverviewMetrics;
  capacity: CsCapacityMetrics;
  profiles: CsMerchantProfileView[];
  actionQueue: CsQueueItem[];
  interactions: CsInteractionLogRow[];
}

export function CustomerSuccessClient({
  locale,
  evaluatedAt,
  overview,
  capacity,
  profiles,
  actionQueue,
  interactions,
}: CustomerSuccessClientProps) {
  const isAr = locale === "ar";
  const router = useRouter();
  const [stageFilter, setStageFilter] = React.useState<string>("ALL");
  const [selectedOrgId, setSelectedOrgId] = React.useState<string>(
    profiles[0]?.organizationId ?? "",
  );
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Selected merchant detail state
  const selectedProfile =
    profiles.find((p) => p.organizationId === selectedOrgId) ?? profiles[0] ?? null;

  const [editStage, setEditStage] = React.useState<CsPipelineStage>(
    selectedProfile?.csStage ?? "NEW_MERCHANT",
  );
  const [editFollowUp, setEditFollowUp] = React.useState<string>(
    selectedProfile?.nextFollowUpAt?.slice(0, 10) ?? "",
  );
  const [editNotes, setEditNotes] = React.useState<string>(
    selectedProfile?.notes ?? "",
  );

  // Manual interaction / call logger
  const [logChannel, setLogChannel] = React.useState<
    "PHONE" | "WHATSAPP_MANUAL" | "EMAIL_MANUAL" | "IN_PERSON" | "INTERNAL_NOTE"
  >("PHONE");
  const [logOutcome, setLogOutcome] = React.useState<
    | "REACHED"
    | "NO_ANSWER"
    | "CALLBACK_REQUESTED"
    | "ISSUE_RESOLVED"
    | "RENEWAL_CONFIRMED"
    | "CHURN_CONFIRMED"
    | "NOTE_RECORDED"
  >("REACHED");
  const [logDuration, setLogDuration] = React.useState("10");
  const [logSummary, setLogSummary] = React.useState("");

  // Feedback / support issue form
  const [fbType, setFbType] = React.useState<"NPS" | "CSAT" | "SUPPORT_ISSUE" | "EXIT_SURVEY">("NPS");
  const [fbScore, setFbScore] = React.useState("8");
  const [fbCritical, setFbCritical] = React.useState(false);
  const [fbComment, setFbComment] = React.useState("");

  // Editable Egyptian Arabic templates
  const [selectedTemplateKey, setSelectedTemplateKey] = React.useState(
    EGYPTIAN_ARABIC_TEMPLATES[0].key,
  );
  const [templateDraft, setTemplateDraft] = React.useState(
    EGYPTIAN_ARABIC_TEMPLATES[0].bodyAr,
  );
  const [copiedTpl, setCopiedTpl] = React.useState(false);

  function selectMerchant(p: CsMerchantProfileView) {
    setSelectedOrgId(p.organizationId);
    setEditStage(p.csStage);
    setEditFollowUp(p.nextFollowUpAt?.slice(0, 10) ?? "");
    setEditNotes(p.notes ?? "");
  }

  async function handleSaveCsProfile() {
    if (!selectedProfile) return;
    setBusy(true);
    setStatusMsg(null);
    const res = await csUpdateMerchantProfileAction({
      organizationId: selectedProfile.organizationId,
      csStage: editStage,
      nextFollowUpAt: editFollowUp ? `${editFollowUp}T12:00:00Z` : null,
      notes: editNotes || null,
      assignToMe: true,
    });
    setBusy(false);
    setStatusMsg(res.ok ? "Saved CS profile & follow-up." : res.error);
    router.refresh();
  }

  async function handleLogInteraction(e: React.FormEvent, templateKey?: string) {
    e.preventDefault();
    if (!selectedProfile || !logSummary.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    const res = await csLogInteractionAction({
      organizationId: selectedProfile.organizationId,
      channel: logChannel,
      direction: logChannel === "INTERNAL_NOTE" ? "INTERNAL" : "OUTBOUND",
      templateKey: templateKey ?? null,
      summary: logSummary.trim(),
      outcome: logOutcome,
      durationMinutes: Math.max(0, Number(logDuration) || 0),
      confirmedSent: true,
    });
    setBusy(false);
    if (res.ok) {
      setLogSummary("");
      setStatusMsg("Interaction logged & support workload updated.");
      router.refresh();
    } else {
      setStatusMsg(res.error);
    }
  }

  async function handleRecordFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProfile || !fbComment.trim()) return;
    setBusy(true);
    const res = await csRecordMerchantFeedbackAction({
      organizationId: selectedProfile.organizationId,
      feedbackType: fbType,
      score: fbType === "SUPPORT_ISSUE" ? null : Number(fbScore),
      isCriticalIssue: fbCritical,
      comment: fbComment.trim(),
    });
    setBusy(false);
    if (res.ok) {
      setFbComment("");
      setFbCritical(false);
      setStatusMsg("Merchant feedback recorded.");
      router.refresh();
    } else {
      setStatusMsg(res.error);
    }
  }

  async function handleTaskAction(
    taskId: string,
    action: "ASSIGN_ME" | "COMPLETE" | "REOPEN" | "DISMISS",
  ) {
    setBusy(true);
    await csManageTaskAction({ taskId, action });
    setBusy(false);
    router.refresh();
  }

  const filteredProfiles =
    stageFilter === "ALL"
      ? profiles
      : profiles.filter((p) => p.csStage === stageFilter);

  const playbook = selectedProfile
    ? buildThirtyDayPlaybook({
        category: selectedProfile.category,
        activatedAtIso: selectedProfile.activatedAt,
        periodEndsAtIso: selectedProfile.periodEndsAt,
      })
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142431]">
            {isAr ? "مركز قيادة نجاح العملاء (CS)" : "Customer Success Command Center"}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isAr
              ? `آخر تقييم: ${formatDateTime(evaluatedAt, locale)} • إدارة التفعيل، الصحة، التجديد، والتسرب من مكان واحد.`
              : `Last evaluated: ${formatDateTime(evaluatedAt, locale)} • Manage activation, adoption, renewals, and churn without external messaging automation.`}
          </p>
        </div>

        <Button size="sm" variant="outline" onClick={() => router.refresh()}>
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{isAr ? "تحديث البيانات" : "Refresh"}</span>
        </Button>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-[#123E5C]/25 bg-[#123E5C]/5 px-4 py-2.5 text-xs font-medium text-[#123E5C]">
          {statusMsg}
        </div>
      )}

      {/* Separated Verified Financial Metrics vs Operational Metrics */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-4 space-y-3 border-[#123E5C]/20">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#123E5C]">
              {isAr ? "مؤشرات مالية موثقة (Verified Financial)" : "Verified Financial Metrics"}
            </h2>
            <Badge variant="success">{isAr ? "مدفوعات مؤكدة" : "Confirmed Payments"}</Badge>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">{isAr ? "دافعون نشطون" : "Active Paying"}</p>
              <p className="mt-1 text-lg font-bold text-[#142431] tabular-nums">{overview.activePayingMerchants}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">MRR</p>
              <p className="mt-1 text-lg font-bold text-[#142431] tabular-nums">{overview.monthlyRecurringRevenueEgp} EGP</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">{isAr ? "تجديدات قريبة (٧ي)" : "Renewals (7d)"}</p>
              <p className="mt-1 text-lg font-bold text-amber-700 tabular-nums">{overview.upcomingRenewals7d}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">{isAr ? "منتهي / متوقف" : "Recently Churned"}</p>
              <p className="mt-1 text-lg font-bold text-rose-700 tabular-nums">{overview.recentlyChurnedMerchants}</p>
            </div>
          </div>
        </Card>

        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              {isAr ? "مؤشرات التشغيل والصحة (Operational)" : "Operational & CS Metrics"}
            </h2>
            <Badge variant="neutral">{isAr ? "تشغيلي" : "Non-Financial"}</Badge>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">{isAr ? "بانتظار أول زيارة" : "Awaiting 1st Value"}</p>
              <p className="mt-1 text-lg font-bold text-[#142431] tabular-nums">{overview.awaitingFirstValueMerchants}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">{isAr ? "سليم / معرض للخطر" : "Healthy / At Risk"}</p>
              <p className="mt-1 text-lg font-bold text-[#142431] tabular-nums">
                {overview.healthyMerchants} / <span className="text-rose-600">{overview.atRiskMerchants}</span>
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">{isAr ? "متابعات متأخرة" : "Overdue Follow-ups"}</p>
              <p className="mt-1 text-lg font-bold text-amber-700 tabular-nums">{overview.overdueFollowUps}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">{isAr ? "مشاكل حرجة" : "Open Critical"}</p>
              <p className="mt-1 text-lg font-bold text-rose-700 tabular-nums">{overview.openCriticalIssues}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Capacity Management Hypothesis Banner */}
      <Card className="p-4 border-[#E4AD45]/40 bg-[#E4AD45]/10 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-3">
          <Clock className="h-5 w-5 text-[#7A5611]" />
          <div>
            <p className="font-bold text-[#142431]">
              {isAr ? "إدارة سعة الدعم الأسبوعية (فرضية تشغيلية)" : "CS Capacity Management (Operational Hypothesis)"}
            </p>
            <p className="text-slate-700">{capacity.isHypothesisNote}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-4 tabular-nums">
          <div>
            <span className="text-slate-500">{isAr ? "الأسبوعي المسجل:" : "Weekly Logged:"}</span>{" "}
            <strong>{capacity.weeklySupportMinutesLogged} / {capacity.targetWeeklySupportMinutes} min</strong>
          </div>
          <div>
            <span className="text-slate-500">{isAr ? "المتوسط/تاجر:" : "Avg/Merchant:"}</span>{" "}
            <strong>{capacity.avgSupportMinutesPerMerchant} min</strong>
          </div>
          <div>
            <span className="text-slate-500">{isAr ? "مهام مفتوحة:" : "Open Tasks:"}</span>{" "}
            <strong>{capacity.openTasksCount} (~{capacity.estimatedOpenTaskWorkloadMinutes} min)</strong>
          </div>
          <Badge variant={capacity.utilizationPct > 100 ? "danger" : "gold"}>
            {capacity.utilizationPct}% {isAr ? "سعة" : "Load"}
          </Badge>
        </div>
      </Card>

      {/* Main Command Center Tabs */}
      <Tabs defaultValue="queue" className="space-y-4">
        <TabsList className="flex flex-wrap">
          <TabsTrigger value="queue">
            {isAr ? "طابور الإجراءات اليومية" : "Daily Action Queue"} ({actionQueue.filter((q) => q.status === "OPEN" || q.status === "IN_PROGRESS").length})
          </TabsTrigger>
          <TabsTrigger value="profiles">
            {isAr ? "ملفات التجار وخط السير" : "Merchant Profiles & Pipeline"} ({profiles.length})
          </TabsTrigger>
          <TabsTrigger value="toolkit">
            {isAr ? "أداة التواصل اليدوي (مصري)" : "Manual Egyptian Arabic Toolkit"}
          </TabsTrigger>
          <TabsTrigger value="history">
            {isAr ? "سجل التفاعلات" : "Interaction History"} ({interactions.length})
          </TabsTrigger>
        </TabsList>

        {/* 1. Prioritized Daily Action Queue */}
        <TabsContent value="queue">
          <Card className="p-5 space-y-3">
            <h2 className="text-base font-bold text-[#142431]">
              {isAr ? "طابور الأولويات اليومية (١ إلى ٧)" : "Prioritized Daily Action Queue (1–7)"}
            </h2>
            <div className="divide-y divide-slate-100">
              {actionQueue.map((q) => (
                <div key={q.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={q.priority === "URGENT" ? "danger" : q.priority === "HIGH" ? "warning" : "neutral"}>
                        {q.priority}
                      </Badge>
                      <span className="font-semibold text-[#123E5C]">{q.queueCategoryLabel}</span>
                      <span className="font-bold text-[#142431]">{q.organizationName}</span>
                      <Badge variant={q.status === "COMPLETED" ? "success" : "neutral"}>{q.status}</Badge>
                    </div>
                    <p className="text-slate-600">{q.recommendedIntervention}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {(q.status === "OPEN" || q.status === "IN_PROGRESS") ? (
                      <>
                        {q.status === "OPEN" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void handleTaskAction(q.id, "ASSIGN_ME")}
                          >
                            {isAr ? "تعيين لي" : "Assign Me"}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busy}
                          onClick={() => void handleTaskAction(q.id, "COMPLETE")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{isAr ? "إتمام" : "Complete"}</span>
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleTaskAction(q.id, "REOPEN")}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{isAr ? "إعادة فتح" : "Reopen"}</span>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              {actionQueue.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500">
                  {isAr ? "لا توجد مهام في الطابور حالياً." : "No tasks in the action queue."}
                </p>
              )}
            </div>
          </Card>
        </TabsContent>

        {/* 2. Merchant Success Profiles & 11-Stage Pipeline */}
        <TabsContent value="profiles">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Left List */}
            <Card className="p-4 space-y-3 lg:col-span-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#142431] flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  {isAr ? "تصفية حسب المرحلة" : "Filter by CS Stage"}
                </span>
              </div>
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
              >
                <option value="ALL">{isAr ? "كل المراحل" : "All CS Stages"}</option>
                {CS_PIPELINE_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {isAr ? CS_STAGE_LABELS[st].ar : CS_STAGE_LABELS[st].en}
                  </option>
                ))}
              </select>

              <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                {filteredProfiles.map((p) => (
                  <button
                    key={p.organizationId}
                    type="button"
                    onClick={() => selectMerchant(p)}
                    className={`w-full text-start py-2.5 px-2 rounded-lg transition-colors ${
                      selectedProfile?.organizationId === p.organizationId
                        ? "bg-[#123E5C]/10"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#142431] truncate">{p.organizationName}</p>
                      <Badge
                        variant={
                          p.evaluation.riskLevel === "AT_RISK"
                            ? "danger"
                            : p.evaluation.riskLevel === "HEALTHY"
                              ? "success"
                              : "warning"
                        }
                      >
                        {p.evaluation.healthScore}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {isAr ? CS_STAGE_LABELS[p.csStage].ar : CS_STAGE_LABELS[p.csStage].en} •{" "}
                      {p.subscriptionStatus}
                    </p>
                  </button>
                ))}
              </div>
            </Card>

            {/* Right Merchant Success Profile Detail */}
            <Card className="p-5 space-y-5 lg:col-span-2">
              {selectedProfile ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h3 className="text-lg font-bold text-[#142431]">{selectedProfile.organizationName}</h3>
                      <p className="text-xs text-slate-500">
                        {selectedProfile.category} • {selectedProfile.ownerName ?? "Owner"} •{" "}
                        {selectedProfile.ownerPhone ?? selectedProfile.ownerEmail ?? "No contact"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="indigo">Sub: {selectedProfile.subscriptionStatus}</Badge>
                      <Badge variant="gold">Health: {selectedProfile.evaluation.healthScore}/100</Badge>
                    </div>
                  </div>

                  {/* Privacy-Preserving Aggregated Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="text-slate-500">Milestones</p>
                      <p className="font-bold text-[#142431]">{selectedProfile.milestonesCompleted}/12</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="text-slate-500">Customers</p>
                      <p className="font-bold text-[#142431]">{selectedProfile.totalCustomers}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="text-slate-500">Visits</p>
                      <p className="font-bold text-[#142431]">{selectedProfile.totalVisits}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="text-slate-500">Returning</p>
                      <p className="font-bold text-[#142431]">{selectedProfile.returningCustomers}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="text-slate-500">Rewards</p>
                      <p className="font-bold text-[#142431]">
                        {selectedProfile.rewardsRedeemed}/{selectedProfile.rewardsEarned}
                      </p>
                    </div>
                  </div>

                  {/* CS Stage, Follow-up & Notes */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs border-t border-slate-100 pt-4">
                    <div className="space-y-1">
                      <Label>{isAr ? "مرحلة نجاح العملاء" : "CS Stage (Independent)"}</Label>
                      <select
                        value={editStage}
                        onChange={(e) => setEditStage(e.target.value as CsPipelineStage)}
                        className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
                      >
                        {CS_PIPELINE_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {isAr ? CS_STAGE_LABELS[st].ar : CS_STAGE_LABELS[st].en}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label>{isAr ? "موعد المتابعة القادم" : "Next Follow-Up Date"}</Label>
                      <Input
                        type="date"
                        value={editFollowUp}
                        onChange={(e) => setEditFollowUp(e.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="flex items-end">
                      <Button size="sm" variant="primary" disabled={busy} onClick={() => void handleSaveCsProfile()} className="w-full">
                        {isAr ? "حفظ وتعيين لي" : "Save & Assign to Me"}
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">{isAr ? "ملاحظات داخلية" : "Internal CS Notes"}</Label>
                    <Textarea
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      rows={2}
                      className="text-xs"
                    />
                  </div>

                  {/* Log Call / Note + Record Feedback */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 pt-4">
                    <form onSubmit={(e) => void handleLogInteraction(e)} className="space-y-2.5 text-xs">
                      <p className="font-bold text-[#142431] flex items-center gap-1.5">
                        <PhoneCall className="h-3.5 w-3.5 text-[#123E5C]" />
                        {isAr ? "تسجيل مكالمة أو تواصل" : "Record Call / Interaction"}
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        <select
                          value={logChannel}
                          onChange={(e) => setLogChannel(e.target.value as typeof logChannel)}
                          className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-[11px]"
                        >
                          <option value="PHONE">Phone</option>
                          <option value="WHATSAPP_MANUAL">WhatsApp (Manual)</option>
                          <option value="EMAIL_MANUAL">Email (Manual)</option>
                          <option value="INTERNAL_NOTE">Note</option>
                        </select>
                        <select
                          value={logOutcome}
                          onChange={(e) => setLogOutcome(e.target.value as typeof logOutcome)}
                          className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-[11px]"
                        >
                          <option value="REACHED">Reached</option>
                          <option value="NO_ANSWER">No Answer</option>
                          <option value="CALLBACK_REQUESTED">Callback</option>
                          <option value="RENEWAL_CONFIRMED">Renewal OK</option>
                          <option value="ISSUE_RESOLVED">Resolved</option>
                        </select>
                        <Input
                          type="number"
                          min={0}
                          max={480}
                          value={logDuration}
                          onChange={(e) => setLogDuration(e.target.value)}
                          placeholder="Min"
                          className="h-8 text-[11px]"
                        />
                      </div>
                      <Input
                        value={logSummary}
                        onChange={(e) => setLogSummary(e.target.value)}
                        placeholder={isAr ? "ملخص المكالمة..." : "Summary of call or outreach..."}
                        className="h-8 text-xs"
                      />
                      <Button type="submit" size="sm" variant="outline" disabled={busy || !logSummary.trim()}>
                        {isAr ? "تسجيل التفاعل" : "Log Interaction"}
                      </Button>
                    </form>

                    <form onSubmit={(e) => void handleRecordFeedback(e)} className="space-y-2.5 text-xs">
                      <p className="font-bold text-[#142431] flex items-center gap-1.5">
                        <MessageSquare className="h-3.5 w-3.5 text-[#E4AD45]" />
                        {isAr ? "تسجيل تقييم أو مشكلة دعم" : "Record Feedback / Support Issue"}
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        <select
                          value={fbType}
                          onChange={(e) => setFbType(e.target.value as typeof fbType)}
                          className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-[11px]"
                        >
                          <option value="NPS">NPS (0-10)</option>
                          <option value="CSAT">CSAT (0-10)</option>
                          <option value="SUPPORT_ISSUE">Support Issue</option>
                          <option value="EXIT_SURVEY">Exit Survey</option>
                        </select>
                        <Input
                          type="number"
                          min={0}
                          max={10}
                          value={fbScore}
                          onChange={(e) => setFbScore(e.target.value)}
                          disabled={fbType === "SUPPORT_ISSUE"}
                          className="h-8 text-[11px]"
                        />
                        <label className="flex items-center gap-1 text-[11px] text-rose-700 font-medium">
                          <input
                            type="checkbox"
                            checked={fbCritical}
                            onChange={(e) => setFbCritical(e.target.checked)}
                          />
                          Critical
                        </label>
                      </div>
                      <Input
                        value={fbComment}
                        onChange={(e) => setFbComment(e.target.value)}
                        placeholder={isAr ? "تفاصيل التقييم أو المشكلة..." : "Feedback or issue details..."}
                        className="h-8 text-xs"
                      />
                      <Button type="submit" size="sm" variant="outline" disabled={busy || !fbComment.trim()}>
                        {isAr ? "حفظ التقييم" : "Record Feedback"}
                      </Button>
                    </form>
                  </div>

                  {/* First 30-Day Playbook Schedule */}
                  <div className="border-t border-slate-100 pt-4 space-y-2">
                    <p className="text-xs font-bold text-[#142431]">
                      {isAr ? "خطة أول ٣٠ يوم (مُعدّلة حسب النشاط)" : "First 30-Day Playbook (Category & Expiry Adjusted)"}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      {playbook.map((step) => (
                        <div key={step.key} className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5">
                          <p className="font-bold text-[#123E5C]">
                            {isAr ? step.timingLabelAr : step.timingLabelEn} — {isAr ? step.goalAr : step.goalEn}
                          </p>
                          <p className="text-slate-600 mt-0.5">{isAr ? step.actionAr : step.actionEn}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-500">No merchants available.</p>
              )}
            </Card>
          </div>
        </TabsContent>

        {/* 3. Manual Egyptian Arabic Communication Toolkit */}
        <TabsContent value="toolkit">
          <Card className="p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#142431]">
                {isAr ? "قوالب التواصل اليدوي بالعامية المصرية" : "Manual Egyptian Arabic Communication Toolkit"}
              </h2>
              <p className="text-xs text-slate-500">
                {isAr
                  ? "انسخ الرسالة وعدّلها ثم أرسلها يدوياً — لا يتم إرسال أي رسائل تلقائياً."
                  : "Edit, copy, and send manually via WhatsApp/Phone. No automated external messages are sent."}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {EGYPTIAN_ARABIC_TEMPLATES.map((tpl) => (
                <Button
                  key={tpl.key}
                  size="sm"
                  variant={selectedTemplateKey === tpl.key ? "primary" : "outline"}
                  onClick={() => {
                    setSelectedTemplateKey(tpl.key);
                    setTemplateDraft(tpl.bodyAr);
                  }}
                >
                  {isAr ? tpl.titleAr : tpl.titleEn}
                </Button>
              ))}
            </div>

            <Textarea
              value={templateDraft}
              onChange={(e) => setTemplateDraft(e.target.value)}
              rows={4}
              dir="rtl"
              className="text-sm"
            />

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(templateDraft);
                  setCopiedTpl(true);
                  setTimeout(() => setCopiedTpl(false), 2000);
                }}
              >
                {copiedTpl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedTpl ? (isAr ? "تم النسخ" : "Copied") : (isAr ? "نسخ النص" : "Copy Message")}</span>
              </Button>

              {selectedProfile && (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await csLogInteractionAction({
                      organizationId: selectedProfile.organizationId,
                      channel: "WHATSAPP_MANUAL",
                      direction: "OUTBOUND",
                      templateKey: selectedTemplateKey,
                      summary: `Manual template (${selectedTemplateKey}): ${templateDraft.slice(0, 120)}`,
                      outcome: "REACHED",
                      durationMinutes: 5,
                      confirmedSent: true,
                    });
                    setBusy(false);
                    setStatusMsg(`Confirmed & logged manual message for ${selectedProfile.organizationName}.`);
                    router.refresh();
                  }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    {isAr
                      ? `تأكيد الإرسال وتسجيله لـ ${selectedProfile.organizationName}`
                      : `Confirm Sent & Log for ${selectedProfile.organizationName}`}
                  </span>
                </Button>
              )}
            </div>
          </Card>
        </TabsContent>

        {/* 4. Interaction History */}
        <TabsContent value="history">
          <Card className="p-5 space-y-3">
            <h2 className="text-base font-bold text-[#142431]">
              {isAr ? "سجل التفاعلات والدعم" : "Interaction & Support Workload History"}
            </h2>
            <div className="divide-y divide-slate-100 text-xs">
              {interactions.map((item) => (
                <div key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#142431]">{item.organizationName}</span>
                      <Badge variant="neutral">{item.channel}</Badge>
                      <Badge variant="success">{item.outcome}</Badge>
                      <span className="text-slate-500 tabular-nums">{item.durationMinutes} min</span>
                    </div>
                    <p className="text-slate-600 mt-1">{item.summary}</p>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {formatDateTime(item.contactedAt, locale)}
                  </span>
                </div>
              ))}
              {interactions.length === 0 && (
                <p className="py-6 text-center text-slate-500">
                  {isAr ? "لا توجد تفاعلات مسجلة بعد." : "No interactions logged yet."}
                </p>
              )}
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
