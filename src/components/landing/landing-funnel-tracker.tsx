"use client";

import * as React from "react";
import { trackFunnelClient } from "@/lib/analytics/funnel-client";

export function LandingFunnelTracker() {
  React.useEffect(() => {
    trackFunnelClient("landing_page_viewed");
  }, []);

  return null;
}
