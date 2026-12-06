import "server-only";
import crypto from "node:crypto";

function getQrSigningSecret(): string {
  const secret = process.env.CARD_QR_SIGNING_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("CARD_QR_SIGNING_SECRET must be configured in production (min 16 chars).");
  }
  return "dev-only-loyalty-studio-qr-signing-secret-v1";
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function generateCardCode(): string {
  // 16 random bytes encoded as uppercase base32-like hex chunks (non-sequential)
  const raw = crypto.randomBytes(12).toString("hex").toUpperCase();
  return `LS-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}

/**
 * Generates an HMAC-signed QR token from a non-sequential opaque cardCode.
 * The QR payload identifies the loyalty account securely for authenticated staff scanners,
 * while remaining completely distinct from the customer's /card/[token] URL credential.
 */
export function buildSignedQrToken(cardCode: string): string {
  const sig = crypto
    .createHmac("sha256", getQrSigningSecret())
    .update(`qr:v1:${cardCode}`, "utf8")
    .digest("base64url")
    .slice(0, 24);
  return `ls1.${cardCode}.${sig}`;
}

export function verifySignedQrToken(qrToken: string): { valid: boolean; cardCode: string | null } {
  const trimmed = qrToken.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || parts[0] !== "ls1") {
    return { valid: false, cardCode: null };
  }
  const [, cardCode, sig] = parts;
  if (!cardCode || !sig) {
    return { valid: false, cardCode: null };
  }
  const expected = buildSignedQrToken(cardCode).split(".")[2];
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, cardCode: null };
  }
  return { valid: true, cardCode };
}

export function hashPrivacySignal(input: string | null | undefined): string | null {
  if (!input) return null;
  return sha256Hex(`${getQrSigningSecret()}:${input}`).slice(0, 32);
}

export function issueNewCardCredentials() {
  const rawAccessToken = generateOpaqueToken(32);
  const cardCode = generateCardCode();
  const qrToken = buildSignedQrToken(cardCode);
  return {
    rawAccessToken,
    accessTokenDigest: sha256Hex(rawAccessToken),
    cardCode,
    qrToken,
    scanTokenDigest: sha256Hex(qrToken),
  };
}
