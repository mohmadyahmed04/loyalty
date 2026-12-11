import Link from "next/link";
import {
  Award,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  HelpCircle,
  History,
  Palette,
  QrCode,
  Receipt,
  Settings,
  Shield,
  Sparkles,
  Store,
  UserCog,
} from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMerchantEntitlements, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { formatLocalizedSubscriptionStatus } from "@/lib/loyalty/localization";
import { LanguageToggle } from "@/components/layout/language-toggle";
import { MoreSignOutButton } from "@/components/merchant/more-signout-button";
import { Badge, Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function MerchantMorePage() {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const isAr = locale === "ar";
  const Chevron = isAr ? ChevronLeft : ChevronRight;

  const supabase = await createSupabaseServerClient();
  const [entitlements, { data: programs }] = await Promise.all([
    getMerchantEntitlements(auth),
    supabase
      .from("loyalty_programs")
      .select("id")
      .eq("organization_id", auth.membership.organizationId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const firstProgramId = programs?.[0]?.id ?? null;
  const studioHref = firstProgramId
    ? `/merchant/cards/${firstProgramId}/editor`
    : "/merchant/cards/new";

  const groups = [
    {
      title: isAr ? "برنامج الولاء" : "Loyalty Program",
      items: [
        {
          href: "/merchant/cards",
          label: isAr ? "تعديل برنامج الولاء" : "Manage Loyalty Program",
          icon: CreditCard,
        },
        {
          href: studioHref,
          label: isAr ? "تصميم البطاقة" : "Card Designer",
          icon: Palette,
        },
        {
          href: "/merchant/rewards",
          label: isAr ? "المكافآت" : "Rewards",
          icon: Award,
        },
        {
          href: "/merchant/qr-studio",
          label: isAr ? "دعوة العملاء وQR الذكي" : "Customer Invite & Smart QR",
          icon: QrCode,
        },
      ],
    },
    {
      title: isAr ? "إدارة النشاط" : "Business Operations",
      items: [
        {
          href: "/merchant/staff",
          label: isAr ? "الموظفون" : "Staff & Cashiers",
          icon: UserCog,
        },
        {
          href: "/merchant/settings",
          label: isAr ? "الفروع وبيانات النشاط" : "Branches & Business Profile",
          icon: Store,
        },
        {
          href: "/merchant/visits",
          label: isAr ? "سجل الزيارات والعمليات" : "Activity & Visit Log",
          icon: History,
        },
      ],
    },
    {
      title: isAr ? "الاشتراك" : "Subscription",
      items: [
        {
          href: "/merchant/subscription",
          label: isAr ? "الباقة الحالية والتجديد وسجل المدفوعات" : "Current Plan, Renewal & Payments",
          icon: Receipt,
          badge: formatLocalizedSubscriptionStatus(entitlements.status, locale),
        },
      ],
    },
    ...(entitlements.features.recall_advisor || entitlements.features.recall_insights
      ? [
          {
            title: isAr ? "أدوات النمو" : "Growth Tools",
            items: [
              {
                href: studioHref,
                label: isAr ? "مستشار الولاء" : "Recall Advisor",
                icon: Sparkles,
              },
              {
                href: "/merchant/analytics",
                label: isAr ? "التحليلات المتقدمة (Recall Insights)" : "Recall Insights",
                icon: BarChart3,
              },
            ],
          },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#142431]">
          {isAr ? "المزيد والإعدادات" : "More & Settings"}
        </h1>
        <p className="text-xs text-[#8196A5]">
          {auth.membership.organization.name} •{" "}
          {isAr ? entitlements.planNameAr : entitlements.planName}
        </p>
      </div>

      {groups.map((group) => (
        <div key={group.title} className="space-y-1.5">
          <h2 className="px-1 text-xs font-bold text-[#8196A5]">{group.title}</h2>
          <Card className="divide-y divide-zinc-100 overflow-hidden">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={`${group.title}-${item.label}`}
                  href={item.href}
                  className="flex min-h-[48px] items-center justify-between px-4 py-3 text-sm font-medium text-[#142431] hover:bg-[#F8F9FB] transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0 text-[#123E5C]" />
                    <span>{item.label}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    {"badge" in item && item.badge && (
                      <Badge variant={entitlements.operational ? "success" : "danger"}>
                        {item.badge}
                      </Badge>
                    )}
                    <Chevron className="h-4 w-4 text-[#8196A5]" />
                  </span>
                </Link>
              );
            })}
          </Card>
        </div>
      ))}

      <div className="space-y-1.5">
        <h2 className="px-1 text-xs font-bold text-[#8196A5]">
          {isAr ? "الحساب والمساعدة" : "Account & Support"}
        </h2>
        <Card className="divide-y divide-zinc-100 overflow-hidden">
          <Link
            href="/merchant/settings"
            className="flex min-h-[48px] items-center justify-between px-4 py-3 text-sm font-medium text-[#142431] hover:bg-[#F8F9FB] transition-colors"
          >
            <span className="flex items-center gap-3">
              <Settings className="h-4 w-4 shrink-0 text-[#123E5C]" />
              <span>{isAr ? "إعدادات الحساب" : "Account Settings"}</span>
            </span>
            <Chevron className="h-4 w-4 text-[#8196A5]" />
          </Link>

          <div className="flex min-h-[48px] items-center justify-between px-4 py-2.5 text-sm font-medium text-[#142431]">
            <span>{isAr ? "اللغة" : "Language"}</span>
            <LanguageToggle locale={locale} />
          </div>

          <a
            href="mailto:mohmadyahmed04@gmail.com"
            className="flex min-h-[48px] items-center justify-between px-4 py-3 text-sm font-medium text-[#142431] hover:bg-[#F8F9FB] transition-colors"
          >
            <span className="flex items-center gap-3">
              <HelpCircle className="h-4 w-4 shrink-0 text-[#123E5C]" />
              <span>{isAr ? "الدعم الفني" : "Technical Support"}</span>
            </span>
            <Chevron className="h-4 w-4 text-[#8196A5]" />
          </a>

          {auth.profile.platform_role === "PLATFORM_ADMIN" && (
            <Link
              href="/admin"
              className="flex min-h-[48px] items-center justify-between px-4 py-3 text-sm font-semibold text-[#123E5C] bg-[#E4AD45]/10 hover:bg-[#E4AD45]/20 transition-colors"
            >
              <span className="flex items-center gap-3">
                <Shield className="h-4 w-4 shrink-0 text-[#B7791F]" />
                <span>{isAr ? "لوحة مدير المنصة" : "Super Admin Console"}</span>
              </span>
              <Chevron className="h-4 w-4 text-[#B7791F]" />
            </Link>
          )}

          <MoreSignOutButton isAr={isAr} />
        </Card>
      </div>
    </div>
  );
}
