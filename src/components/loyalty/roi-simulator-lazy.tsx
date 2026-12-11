"use client";

import dynamic from "next/dynamic";
import type { AppLocale } from "@/config/brand";

const LazyRoiSimulator = dynamic(
  () => import("@/components/loyalty/roi-simulator").then((mod) => mod.RoiSimulator),
  { ssr: false, loading: () => null },
);

export function RoiSimulatorLazy(props: {
  locale: AppLocale;
  initialRequiredVisits?: number;
}) {
  return <LazyRoiSimulator {...props} />;
}
