"use client";

import type { FunnelEventName } from "./funnel";

const SESSION_KEY = "recall_anon_sid_v1";
const UTM_KEY = "recall_utm_v1";

export function getOrCreateAnonSessionId(): string {
  if (typeof window === "undefined") return "server-render";
  try {
    let sid = window.localStorage.getItem(SESSION_KEY);
    if (!sid || sid.length < 8) {
      sid =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `sid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(SESSION_KEY, sid);
    }
    return sid;
  } catch {
    return `sid_${Date.now()}`;
  }
}

function getAttribution(): {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  referrer?: string;
} {
  if (typeof window === "undefined") return {};
  try {
    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get("utm_source") || undefined;
    const utmMedium = params.get("utm_medium") || undefined;
    const utmCampaign = params.get("utm_campaign") || undefined;

    if (utmSource || utmMedium || utmCampaign) {
      window.sessionStorage.setItem(
        UTM_KEY,
        JSON.stringify({ utmSource, utmMedium, utmCampaign }),
      );
      return { utmSource, utmMedium, utmCampaign, referrer: document.referrer || undefined };
    }

    const stored = window.sessionStorage.getItem(UTM_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as {
        utmSource?: string;
        utmMedium?: string;
        utmCampaign?: string;
      };
      return { ...parsed, referrer: document.referrer || undefined };
    }
    return { referrer: document.referrer || undefined };
  } catch {
    return {};
  }
}

export function trackFunnelClient(
  eventName: FunnelEventName,
  metadata?: Record<string, string | number | boolean>,
): void {
  if (typeof window === "undefined") return;
  try {
    const attr = getAttribution();
    const body = JSON.stringify({
      eventName,
      anonymousSessionId: getOrCreateAnonSessionId(),
      pagePath: window.location.pathname,
      ...attr,
      metadata,
    });
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/public/funnel", blob);
      return;
    }
    void fetch("/api/public/funnel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    });
  } catch {
    // Never interrupt UX on analytics errors
  }
}
