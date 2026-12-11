import { parsePhoneNumberFromString } from "libphonenumber-js";

export interface NormalizedPhoneResult {
  valid: boolean;
  e164: string | null;
  masked: string | null;
}

/**
 * Converts Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits to ASCII 0-9.
 */
export function normalizeArabicDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

/**
 * Normalizes phone numbers to E.164 supporting Egyptian (+20 / 010/011/012/015)
 * as well as any international number with country code.
 */
export function normalizePhoneNumber(
  rawInput: string,
  defaultCountry: "EG" | "SA" | "AE" | "US" = "EG",
): NormalizedPhoneResult {
  const trimmed = normalizeArabicDigits(rawInput).trim();
  if (!trimmed) {
    return { valid: false, e164: null, masked: null };
  }

  // Handle common local Egyptian mobile format (01xxxxxxxxx -> +201xxxxxxxxx)
  let candidate = trimmed.replace(/[\s\-().]/g, "");
  if (candidate.startsWith("00")) {
    candidate = "+" + candidate.slice(2);
  }

  const parsed = candidate.startsWith("+")
    ? parsePhoneNumberFromString(candidate)
    : parsePhoneNumberFromString(candidate, defaultCountry);

  if (!parsed || !parsed.isValid()) {
    return { valid: false, e164: null, masked: null };
  }

  const e164 = parsed.number;
  return {
    valid: true,
    e164,
    masked: maskPhoneE164(e164),
  };
}

export function maskPhoneE164(e164: string): string {
  if (!e164 || e164.length < 6) {
    return "****";
  }
  const prefix = e164.slice(0, Math.min(4, e164.length - 4));
  const suffix = e164.slice(-3);
  const stars = "*".repeat(Math.max(4, e164.length - prefix.length - suffix.length));
  return `${prefix}${stars}${suffix}`;
}
