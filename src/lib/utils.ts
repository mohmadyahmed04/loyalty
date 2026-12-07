import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function slugifyText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function computeCutoffIso(days: number): string {
  return new Date(Date.now() - days * 86400_000).toISOString();
}

export function formatShortDate(iso: string | null | undefined, locale: "en" | "ar" = "en"): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatDateTime(iso: string | null | undefined, locale: "en" | "ar" = "en"): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatInactivityDuration(
  iso: string | null | undefined,
  locale: "en" | "ar" = "en",
): string {
  if (!iso) {
    return locale === "ar" ? "لا توجد زيارات بعد" : "No visits yet";
  }
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) {
    return "—";
  }
  const diffMs = Math.max(0, Date.now() - ts);
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) {
    return locale === "ar" ? "الآن" : "Just now";
  }
  if (minutes < 60) {
    return locale === "ar" ? `منذ ${minutes} دقيقة` : `${minutes}m inactive`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return locale === "ar" ? `منذ ${hours} ساعة` : `${hours}h inactive`;
  }
  const days = Math.floor(hours / 24);
  if (days < 30) {
    return locale === "ar" ? `منذ ${days} يوم` : `${days}d inactive`;
  }
  const months = Math.floor(days / 30);
  return locale === "ar" ? `منذ ${months} شهر` : `${months}mo inactive`;
}
