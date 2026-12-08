import { NextResponse } from "next/server";
import { z } from "zod";
import { FUNNEL_EVENT_NAMES, trackFunnelEventServer } from "@/lib/analytics/funnel";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

const funnelPayloadSchema = z.object({
  eventName: z.enum(FUNNEL_EVENT_NAMES),
  anonymousSessionId: z.string().trim().min(8).max(128),
  pagePath: z.string().trim().max(200).optional(),
  referrer: z.string().trim().max(240).optional(),
  utmSource: z.string().trim().max(120).optional(),
  utmMedium: z.string().trim().max(120).optional(),
  utmCampaign: z.string().trim().max(120).optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export async function POST(request: Request) {
  try {
    if (!getSupabasePublicEnv().isConfigured) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const body = await request.json().catch(() => null);
    const parsed = funnelPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid funnel event" }, { status: 400 });
    }

    await trackFunnelEventServer({
      eventName: parsed.data.eventName,
      anonymousSessionId: parsed.data.anonymousSessionId,
      pagePath: parsed.data.pagePath ?? null,
      referrer: parsed.data.referrer ?? null,
      utmSource: parsed.data.utmSource ?? null,
      utmMedium: parsed.data.utmMedium ?? null,
      utmCampaign: parsed.data.utmCampaign ?? null,
      metadata: parsed.data.metadata ?? {},
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
