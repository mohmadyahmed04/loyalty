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

export function hashRecoveryPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin.trim(), salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyRecoveryPin(pin: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(pin.trim(), salt, 32);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

const RECOVERY_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateRecoveryCode(): string {
  const bytes = crypto.randomBytes(8);
  let chars = "";
  for (let i = 0; i < 8; i++) {
    chars += RECOVERY_CODE_ALPHABET[bytes[i] % RECOVERY_CODE_ALPHABET.length];
  }
  return `RC-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function normalizeRecoveryCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function deriveCookieEncryptionKey(): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      getQrSigningSecret(),
      "loyalty-customer-session-salt-v1",
      "aes-256-gcm",
      32,
    ),
  );
}

export function sealCookiePayload(payload: unknown): string {
  const key = deriveCookieEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function unsealCookiePayload<T>(sealed: string): T | null {
  try {
    const parts = sealed.split(".");
    if (parts.length !== 4 || parts[0] !== "v1") return null;
    const [, ivB64, tagB64, dataB64] = parts;
    const key = deriveCookieEncryptionKey();
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivB64, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function buildCardRealtimeTopic(digitalCardId: string): string {
  const mac = crypto
    .createHmac("sha256", getQrSigningSecret())
    .update(`rt:card:v1:${digitalCardId}`, "utf8")
    .digest("hex")
    .slice(0, 32);
  return `card-updates-${mac}`;
}

export function normalizeTransactionReference(ref: string): string {
  return ref
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "");
}

export function getWebhookSigningSecret(): string {
  const secret =
    process.env.N8N_WEBHOOK_SECRET?.trim() || process.env.WEBHOOK_SIGNING_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("N8N_WEBHOOK_SECRET must be configured in production (min 16 chars).");
  }
  return getQrSigningSecret();
}

export function signWebhookPayload(
  secret: string,
  timestamp: string,
  rawBody: string,
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
}

export function verifyWebhookSignature(
  secret: string,
  timestamp: string,
  rawBody: string,
  signatureHex: string | null | undefined,
  maxSkewSeconds = 300,
): boolean {
  if (!signatureHex || !timestamp) return false;
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - tsNum) > maxSkewSeconds) {
    return false;
  }
  const cleanSig = signatureHex.replace(/^sha256=/i, "").trim().toLowerCase();
  const expected = signWebhookPayload(secret, timestamp, rawBody).toLowerCase();
  const a = Buffer.from(cleanSig, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
