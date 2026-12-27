import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const FUNNEL_EVENT_NAMES = [
  "landing_page_viewed",
  "hero_cta_clicked",
  "demo_started",
  "demo_completed",
  "card_design_started",
  "card_design_completed",
  "pricing_viewed",
  "offer_impression",
  "offer_cta_clicked",
  "checkout_started",
  "merchant_application_submitted",
  "payment_instructions_viewed",
  "receipt_submitted",
  "payment_approved",
  "merchant_activated",
  "loyalty_program_published",
  "first_customer_registered",
] as const;

export type FunnelEventName = (typeof FUNNEL_EVENT_NAMES)[number];

export async function trackFunnelEventServer(input: {
  eventName: FunnelEventName;
  anonymousSessionId: string;
  organizationId?: string | null;
  applicationId?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  referrer?: string | null;
  pagePath?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("funnel_events").insert({
      event_name: input.eventName,
      anonymous_session_id: input.anonymousSessionId.slice(0, 128),
      organization_id: input.organizationId ?? null,
      application_id: input.applicationId ?? null,
      utm_source: input.utmSource?.slice(0, 120) ?? null,
      utm_medium: input.utmMedium?.slice(0, 120) ?? null,
      utm_campaign: input.utmCampaign?.slice(0, 120) ?? null,
      referrer: input.referrer?.slice(0, 240) ?? null,
      page_path: input.pagePath?.slice(0, 200) ?? null,
      metadata: input.metadata ?? {},
    });
  } catch {
    // Never break core user flows if analytics insert fails (e.g. before migration 0009)
  }
}
