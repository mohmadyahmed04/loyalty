import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getMerchantSmtpConfig,
  hasEmailHeaderInjection,
  isValidEmailAddress,
  sendMerchantSmtpEmail,
} from "../src/lib/email/smtp";
import { buildMerchantDecisionEmailContent } from "../src/lib/email/templates";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("Dual-Provider Email Architecture (Gmail SMTP for Merchants)", () => {
  it("parses default Gmail SMTP config and marks unconfigured when credentials are missing", () => {
    delete process.env.MERCHANT_EMAIL_PROVIDER;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    delete process.env.SMTP_SECURE;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASSWORD;
    delete process.env.SMTP_FROM_NAME;
    delete process.env.SMTP_FROM_EMAIL;

    const cfg = getMerchantSmtpConfig();
    expect(cfg.provider).toBe("smtp");
    expect(cfg.host).toBe("smtp.gmail.com");
    expect(cfg.port).toBe(465);
    expect(cfg.secure).toBe(true);
    expect(cfg.fromName).toBe("RECALL Accounts");
    expect(cfg.isConfigured).toBe(false);
  });

  it("marks Gmail SMTP configured when valid sender, user, and app password are present", () => {
    process.env.MERCHANT_EMAIL_PROVIDER = "smtp";
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_PORT = "465";
    process.env.SMTP_SECURE = "true";
    process.env.SMTP_USER = "recall.accounts@gmail.com";
    process.env.SMTP_PASSWORD = "abcdabcdabcdabcd";
    process.env.SMTP_FROM_NAME = "RECALL Accounts";
    process.env.SMTP_FROM_EMAIL = "recall.accounts@gmail.com";

    const cfg = getMerchantSmtpConfig();
    expect(cfg.isConfigured).toBe(true);
    expect(cfg.fromEmail).toBe("recall.accounts@gmail.com");
  });

  it("blocks header injection and malformed recipient emails", async () => {
    expect(hasEmailHeaderInjection("RECALL\r\nBcc: evil@example.com")).toBe(true);
    expect(isValidEmailAddress("merchant@cairocoffee.eg")).toBe(true);
    expect(isValidEmailAddress("bad\nemail@example.com")).toBe(false);

    const injected = await sendMerchantSmtpEmail({
      toEmail: "merchant@example.com\r\nBcc: attacker@example.com",
      subject: "Test",
      html: "<p>Hi</p>",
    });
    expect(injected.ok).toBe(false);

    const invalidEmail = await sendMerchantSmtpEmail({
      toEmail: "not-an-email",
      subject: "Test",
      html: "<p>Hi</p>",
    });
    expect(invalidEmail.ok).toBe(false);
  });

  it("verifies SMTP accepted/rejected lists and never falsely reports success on rejection or error", async () => {
    process.env.SMTP_USER = "sender@gmail.com";
    process.env.SMTP_PASSWORD = "app-password";
    process.env.SMTP_FROM_EMAIL = "sender@gmail.com";

    const sendMailOk = vi.fn().mockResolvedValue({
      messageId: "<msg-123@gmail.com>",
      accepted: ["merchant@shop.eg"],
      rejected: [],
      response: "250 2.0.0 OK",
    });

    const okRes = await sendMerchantSmtpEmail(
      {
        toEmail: "merchant@shop.eg",
        subject: "RECALL | تم تأكيد اشتراكك بنجاح",
        html: "<p>Welcome</p>",
        text: "Welcome",
      },
      { sendMail: sendMailOk },
    );
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.messageId).toBe("<msg-123@gmail.com>");
      expect(okRes.accepted).toContain("merchant@shop.eg");
    }

    const sendMailRejected = vi.fn().mockResolvedValue({
      messageId: "<msg-124@gmail.com>",
      accepted: [],
      rejected: ["merchant@shop.eg"],
      response: "550 5.1.1 User unknown",
    });
    const rejRes = await sendMerchantSmtpEmail(
      {
        toEmail: "merchant@shop.eg",
        subject: "RECALL | تم تأكيد اشتراكك بنجاح",
        html: "<p>Welcome</p>",
      },
      { sendMail: sendMailRejected },
    );
    expect(rejRes.ok).toBe(false);

    const sendMailThrows = vi.fn().mockRejectedValue(new Error("Invalid login: 535-5.7.8"));
    const errRes = await sendMerchantSmtpEmail(
      {
        toEmail: "merchant@shop.eg",
        subject: "RECALL | تم تأكيد اشتراكك بنجاح",
        html: "<p>Welcome</p>",
      },
      { sendMail: sendMailThrows },
    );
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.error).toContain("535-5.7.8");
    }
  });

  it("builds the Arabic RTL merchant activation email with required copy and single-use CTA", () => {
    const inviteUrl = "https://loyalty-project.vercel.app/merchant-invite/tok_123456";
    const mail = buildMerchantDecisionEmailContent({
      businessName: "Cairo Roastery",
      decision: "APPROVED_INVITE",
      invitationUrl: inviteUrl,
    });

    expect(mail.subject).toBe("RECALL | تم تأكيد اشتراكك بنجاح");
    expect(mail.html).toContain('dir="rtl"');
    expect(mail.html).toContain("أهلاً بيك في RECALL.");
    expect(mail.html).toContain("300 جنيه");
    expect(mail.html).toContain("إنشاء حسابي وتفعيل الاشتراك");
    expect(mail.html).toContain(inviteUrl);
    expect(mail.text).toContain(inviteUrl);
  });
});
