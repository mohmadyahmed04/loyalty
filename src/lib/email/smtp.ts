import nodemailer from "nodemailer";

export interface MerchantSmtpConfig {
  provider: string;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromName: string;
  fromEmail: string;
  isConfigured: boolean;
}

export interface SmtpSendResult {
  ok: true;
  messageId: string;
  accepted: string[];
  response: string;
}

export interface SmtpSendFailure {
  ok: false;
  error: string;
}

export interface SmtpTransportLike {
  sendMail(options: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text?: string;
  }): Promise<{
    messageId?: string;
    accepted?: unknown[];
    rejected?: unknown[];
    response?: string;
  }>;
}

const EMAIL_RE = /^[^\s@<>()[\]\\,;:\r\n]+@[^\s@<>()[\]\\,;:\r\n]+\.[^\s@<>()[\]\\,;:\r\n]{2,}$/;

export function hasEmailHeaderInjection(value: string): boolean {
  return /[\r\n\0]/.test(value);
}

export function isValidEmailAddress(value: string): boolean {
  const trimmed = value.trim();
  return Boolean(trimmed) && !hasEmailHeaderInjection(trimmed) && EMAIL_RE.test(trimmed);
}

export function getMerchantSmtpConfig(): MerchantSmtpConfig {
  const provider = (process.env.MERCHANT_EMAIL_PROVIDER || "smtp").trim().toLowerCase();
  const host = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const parsedPort = Number(process.env.SMTP_PORT || "465");
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? Math.floor(parsedPort) : 465;
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE.trim().toLowerCase() !== "false"
      : port === 465;
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASSWORD || "").trim();
  const fromName =
    (process.env.SMTP_FROM_NAME || "RECALL Accounts").replace(/[\r\n<>"]/g, "").trim() ||
    "RECALL Accounts";
  const fromEmail = (process.env.SMTP_FROM_EMAIL || user).trim();

  return {
    provider,
    host,
    port,
    secure,
    user,
    pass,
    fromName,
    fromEmail,
    isConfigured:
      provider === "smtp" &&
      Boolean(host && port > 0 && user && pass && isValidEmailAddress(fromEmail)),
  };
}

export async function sendMerchantSmtpEmail(
  params: {
    toEmail: string;
    subject: string;
    html: string;
    text?: string;
  },
  transportOverride?: SmtpTransportLike,
): Promise<SmtpSendResult | SmtpSendFailure> {
  const toEmail = params.toEmail.trim();
  const subject = params.subject.trim();

  if (hasEmailHeaderInjection(toEmail) || hasEmailHeaderInjection(subject)) {
    return { ok: false, error: "Invalid email header characters detected" };
  }
  if (!isValidEmailAddress(toEmail)) {
    return { ok: false, error: "Invalid recipient email address" };
  }

  const cfg = getMerchantSmtpConfig();
  if (cfg.provider !== "smtp") {
    return { ok: false, error: `Unsupported merchant email provider: ${cfg.provider}` };
  }
  if (!cfg.isConfigured && !transportOverride) {
    return {
      ok: false,
      error:
        "Gmail SMTP is not configured. Set SMTP_USER, SMTP_PASSWORD (Google App Password), and SMTP_FROM_EMAIL.",
    };
  }

  const fromHeader = `${cfg.fromName} <${cfg.fromEmail || "no-reply@localhost"}>`;
  const transporter: SmtpTransportLike =
    transportOverride ||
    nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: toEmail,
      subject,
      html: params.html,
      text: params.text,
    });

    const normalizedTo = toEmail.toLowerCase();
    const accepted = (info.accepted || []).map((item) => String(item).trim().toLowerCase());
    const rejected = (info.rejected || []).map((item) => String(item).trim().toLowerCase());

    if (rejected.length > 0 || !accepted.includes(normalizedTo)) {
      return {
        ok: false,
        error: `SMTP did not accept recipient (${rejected.join(", ") || normalizedTo})`,
      };
    }

    return {
      ok: true,
      messageId: info.messageId || `smtp-${Date.now()}`,
      accepted,
      response: info.response || "",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Unexpected SMTP transport failure",
    };
  }
}
