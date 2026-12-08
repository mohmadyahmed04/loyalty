import { cookies } from "next/headers";
import type { AppLocale } from "@/config/brand";
import { DICTIONARIES } from "./dictionaries";

export const LOCALE_COOKIE = "ls_locale";

export async function getRequestLocale(): Promise<AppLocale> {
  try {
    const cookieStore = await cookies();
    const val = cookieStore.get(LOCALE_COOKIE)?.value;
    if (val === "en") return "en";
    if (val === "ar") return "ar";
  } catch {
    // Fallback when called outside request context
  }
  return "ar";
}

export async function getDictionary(locale?: AppLocale) {
  const resolved = locale ?? (await getRequestLocale());
  return {
    locale: resolved,
    dir: resolved === "ar" ? ("rtl" as const) : ("ltr" as const),
    t: DICTIONARIES[resolved],
  };
}
