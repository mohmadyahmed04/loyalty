import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAppBaseUrl } from "@/lib/supabase/env";
import { generateOpaqueToken, sha256Hex } from "@/lib/security/tokens";

function escapeHtml(val: string): string {
  return val
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function maskEmail(email: string): string {
  if (!email.includes("@")) return "ADMIN";
  const [local, domain] = email.split("@", 2);
  if (local.length <= 2) return `${local.slice(0, 1)}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

export function getResendConfig() {
  const provider = (process.env.EMAIL_PROVIDER || "resend").trim().toLowerCase();
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const adminEmail = (process.env.ADMIN_EMAIL || "mohmadyahmed04@gmail.com").trim();
  const emailFrom = (process.env.EMAIL_FROM || "onboarding@resend.dev").trim();
  return {
    provider,
    apiKey,
    adminEmail,
    emailFrom,
    isConfigured: provider === "resend" && Boolean(apiKey && adminEmail && emailFrom),
  };
}

export async function sendResendEmail(input: {
  to: string[];
  subject: string;
  html: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const cfg = getResendConfig();
  if (!cfg.isConfigured) {
    return { ok: false, error: "Resend email credentials are not configured" };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: cfg.emailFrom,
        to: input.to,
        subject: input.subject,
        html: input.html,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      error?: { message?: string };
    };

    if (!res.ok || !data.id) {
      return {
        ok: false,
        error: data.message || data.error?.message || `Resend HTTP ${res.status}`,
      };
    }

    return { ok: true, id: data.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Resend request failed",
    };
  }
}

export function buildAdminPaymentReviewEmailHtml(params: {
  paymentRequestId: string;
  merchantName: string;
  businessName: string;
  merchantEmail: string;
  merchantPhone: string;
  planName: string;
  amountEgp: number;
  currency: string;
  transactionReference: string;
  transferDate: string;
  submittedAt: string;
  status: string;
  reviewUrl: string;
  approveUrl: string;
  rejectUrl: string;
  duplicateEvidenceWarning: boolean;
  duplicateReferenceWarning: boolean;
}): { subject: string; html: string } {
  const amt = Number.isInteger(params.amountEgp)
    ? String(params.amountEgp)
    : params.amountEgp.toFixed(2);
  const subject = `RECALL | طلب اشتراك جديد - ${amt} جنيه`;

  const badges: string[] = [];
  if (params.duplicateEvidenceWarning) {
    badges.push("تحذير أمني: صورة إيصال مكررة (SHA-256)");
  }
  if (params.duplicateReferenceWarning) {
    badges.push("تحذير أمني: رقم مرجع بنكي مكرر");
  }

  const warningsHtml =
    badges.length > 0
      ? `<div style="margin:16px 0;padding:12px 14px;border-radius:10px;background-color:#FEF2F2;border:1px solid #FECACA;color:#991B1B;font-size:13px;font-weight:700;">⚠️ ${escapeHtml(badges.join(" • "))}</div>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#F8FAFC;font-family:Tahoma,Arial,sans-serif;color:#0F172A;direction:rtl;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background-color:#0F172A;padding:20px 24px;color:#FFFFFF;">
        <div style="font-size:12px;letter-spacing:1px;color:#A5B4FC;font-weight:700;">RECALL SAAS</div>
        <h1 style="margin:6px 0 0 0;font-size:20px;line-height:1.4;color:#FFFFFF;">طلب اشتراك جديد بانتظار تأكيدك</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 14px 0;font-size:14px;line-height:1.7;color:#334155;">
          قام التاجر برفع إيصال تحويل عبر <strong>InstaPay (01122380962)</strong>. تأكد من وصول المبلغ في حسابك ثم اضغط على قرارك مباشرة من الأزرار أدناه ليتم إكمال التفعيل وإرسال الدعوة تلقائياً.
          <br />
          <span style="color:#64748B;font-size:12px;">ملاحظة أمنية: الأزرار تفتح شاشة تأكيد محمية بتسجيل دخول المدير لمنع التفعيل التلقائي من برامج فحص الروابط.</span>
        </p>

        ${warningsHtml}

        <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="border-collapse:collapse;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;font-size:13px;">
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;width:40%;">رقم طلب الدفع</td>
            <td style="font-family:monospace;font-weight:700;border-bottom:1px solid #E2E8F0;" dir="ltr">${escapeHtml(params.paymentRequestId)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">اسم التاجر / المالك</td>
            <td style="font-weight:700;border-bottom:1px solid #E2E8F0;">${escapeHtml(params.merchantName)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">اسم النشاط التجاري</td>
            <td style="font-weight:700;border-bottom:1px solid #E2E8F0;">${escapeHtml(params.businessName)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">البريد الإلكتروني</td>
            <td style="font-family:monospace;border-bottom:1px solid #E2E8F0;" dir="ltr">${escapeHtml(params.merchantEmail || "—")}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">رقم الهاتف</td>
            <td style="font-family:monospace;border-bottom:1px solid #E2E8F0;" dir="ltr">${escapeHtml(params.merchantPhone || "—")}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">الباقة</td>
            <td style="font-weight:700;border-bottom:1px solid #E2E8F0;">${escapeHtml(params.planName)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">المبلغ المتوقع</td>
            <td style="font-weight:700;color:#059669;border-bottom:1px solid #E2E8F0;">${escapeHtml(amt)} ${escapeHtml(params.currency)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">رقم المرجع البنكي</td>
            <td style="font-family:monospace;font-weight:700;border-bottom:1px solid #E2E8F0;" dir="ltr">${escapeHtml(params.transactionReference)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">تاريخ التحويل</td>
            <td style="border-bottom:1px solid #E2E8F0;" dir="ltr">${escapeHtml(params.transferDate)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">وقت التقديم</td>
            <td style="border-bottom:1px solid #E2E8F0;" dir="ltr">${escapeHtml(params.submittedAt)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;">الحالة الحالية</td>
            <td style="font-weight:700;" dir="ltr">${escapeHtml(params.status)}</td>
          </tr>
        </table>

        <div style="margin:24px 0 12px 0;text-align:center;">
          <a href="${escapeHtml(params.approveUrl)}" style="display:inline-block;margin:4px;background-color:#059669;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:10px;">
            ✅ تأكيد وقبول الدفع
          </a>
          <a href="${escapeHtml(params.rejectUrl)}" style="display:inline-block;margin:4px;background-color:#DC2626;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:10px;">
            ❌ رفض الدفع
          </a>
        </div>
        <div style="margin:8px 0 4px 0;text-align:center;">
          <a href="${escapeHtml(params.reviewUrl)}" style="display:inline-block;background-color:#4F46E5;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:700;padding:10px 20px;border-radius:10px;">
            مراجعة طلب الدفع
          </a>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html };
}

export async function dispatchPaymentApprovalEmailDirect(
  paymentRequestId: string,
): Promise<{ delivered: boolean; providerMessageId?: string; error?: string }> {
  const cfg = getResendConfig();
  const admin = createSupabaseAdminClient();
  const recipientMasked = maskEmail(cfg.adminEmail);

  const { data: req } = await admin
    .from("payment_requests")
    .select(
      "id, purpose, plan_code, expected_amount, currency, sender_name, transaction_reference, transfer_date, status, duplicate_evidence_warning, duplicate_reference_warning, created_at, application:merchant_applications(business_name, owner_name, email, phone_masked), organization:organizations(name)",
    )
    .eq("id", paymentRequestId)
    .maybeSingle();

  if (!req) {
    return { delivered: false, error: "PAYMENT_REQUEST_NOT_FOUND" };
  }

  if (!["PENDING_VERIFICATION", "SUBMITTED", "CORRECTION_REQUIRED"].includes(req.status)) {
    return { delivered: true };
  }

  if (!cfg.isConfigured) {
    await admin
      .from("payment_requests")
      .update({
        email_delivery_status: "FAILED",
        email_last_error: "Resend email credentials not configured",
      })
      .eq("id", paymentRequestId);
    await admin.from("notification_logs").insert({
      payment_request_id: paymentRequestId,
      channel: "EMAIL",
      recipient_masked: recipientMasked,
      status: "FAILED",
      error_message: "Resend email credentials not configured",
    });
    return { delivered: false, error: "Resend email credentials not configured" };
  }

  const appObj = Array.isArray(req.application) ? req.application[0] : req.application;
  const orgObj = Array.isArray(req.organization) ? req.organization[0] : req.organization;

  const approveToken = generateOpaqueToken(24);
  const rejectToken = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + 24 * 3600_000).toISOString();

  await admin.from("payment_approval_tokens").insert([
    {
      payment_request_id: paymentRequestId,
      token_digest: sha256Hex(approveToken),
      action: "APPROVE",
      admin_whatsapp_id: `EMAIL:${cfg.adminEmail}`,
      expires_at: expiresAt,
    },
    {
      payment_request_id: paymentRequestId,
      token_digest: sha256Hex(rejectToken),
      action: "REJECT",
      admin_whatsapp_id: `EMAIL:${cfg.adminEmail}`,
      expires_at: expiresAt,
    },
  ]);

  const baseUrl = getAppBaseUrl().replace(/\/+$/, "");
  const reviewUrl = `${baseUrl}/admin/payments?requestId=${encodeURIComponent(paymentRequestId)}`;
  const approveUrl = `${baseUrl}/admin/payments/email-action?token=${encodeURIComponent(approveToken)}&action=APPROVE`;
  const rejectUrl = `${baseUrl}/admin/payments/email-action?token=${encodeURIComponent(rejectToken)}&action=REJECT`;

  const { subject, html } = buildAdminPaymentReviewEmailHtml({
    paymentRequestId,
    merchantName: appObj?.owner_name || req.sender_name,
    businessName: orgObj?.name || appObj?.business_name || "Merchant",
    merchantEmail: appObj?.email || "Existing Merchant",
    merchantPhone: appObj?.phone_masked || "",
    planName: req.plan_code === "starter" ? "Starter" : req.plan_code,
    amountEgp: Number(req.expected_amount),
    currency: req.currency || "EGP",
    transactionReference: req.transaction_reference,
    transferDate: req.transfer_date,
    submittedAt: req.created_at,
    status: req.status,
    reviewUrl,
    approveUrl,
    rejectUrl,
    duplicateEvidenceWarning: Boolean(req.duplicate_evidence_warning),
    duplicateReferenceWarning: Boolean(req.duplicate_reference_warning),
  });

  const sendRes = await sendResendEmail({
    to: [cfg.adminEmail],
    subject,
    html,
  });

  if (sendRes.ok) {
    await admin
      .from("notification_jobs")
      .update({
        status: "SUCCEEDED",
        completed_at: new Date().toISOString(),
        last_error: null,
      })
      .eq("payment_request_id", paymentRequestId)
      .eq("job_type", "EMAIL_PAYMENT_APPROVAL");

    await admin
      .from("payment_requests")
      .update({
        email_delivery_status: "SENT",
        email_provider_message_id: sendRes.id,
        email_last_error: null,
      })
      .eq("id", paymentRequestId);

    await admin.from("notification_logs").insert({
      payment_request_id: paymentRequestId,
      channel: "EMAIL",
      recipient_masked: recipientMasked,
      external_message_id: sendRes.id,
      status: "SENT",
    });

    return { delivered: true, providerMessageId: sendRes.id };
  }

  await admin
    .from("notification_jobs")
    .update({
      status: "FAILED",
      last_error: sendRes.error.slice(0, 500),
    })
    .eq("payment_request_id", paymentRequestId)
    .eq("job_type", "EMAIL_PAYMENT_APPROVAL");

  await admin
    .from("payment_requests")
    .update({
      email_delivery_status: "FAILED",
      email_last_error: sendRes.error.slice(0, 500),
    })
    .eq("id", paymentRequestId);

  await admin.from("notification_logs").insert({
    payment_request_id: paymentRequestId,
    channel: "EMAIL",
    recipient_masked: recipientMasked,
    status: "FAILED",
    error_message: sendRes.error.slice(0, 500),
  });

  return { delivered: false, error: sendRes.error };
}

export async function sendMerchantDecisionEmail(params: {
  paymentRequestId: string;
  toEmail: string;
  businessName: string;
  decision: "APPROVED_INVITE" | "APPROVED_RENEWAL" | "REJECTED";
  invitationUrl?: string | null;
  reason?: string | null;
}): Promise<{ delivered: boolean; error?: string }> {
  const cfg = getResendConfig();
  if (!cfg.isConfigured || !params.toEmail || !params.toEmail.includes("@")) {
    return { delivered: false, error: "Email not configured or recipient missing" };
  }

  let subject = "RECALL | تحديث بخصوص طلب الاشتراك";
  let bodyHtml = "";

  if (params.decision === "APPROVED_INVITE" && params.invitationUrl) {
    subject = "RECALL | تم تأكيد الدفع — رابط تفعيل حساب التاجر";
    bodyHtml = `
      <p style="font-size:14px;line-height:1.7;color:#334155;">
        أهلاً بك في <strong>RECALL</strong>! تم التحقق من تحويل InstaPay الخاص بـ <strong>${escapeHtml(params.businessName)}</strong> واعتماد اشتراكك الشهري (باقة Starter).
      </p>
      <p style="font-size:14px;line-height:1.7;color:#334155;">
        اضغط على الزر التالي لإنشاء كلمة المرور وتفعيل لوحة التحكم الخاصة بمتجرك فوراً (الرابط صالح لمرة واحدة فقط):
      </p>
      <div style="margin:24px 0;text-align:center;">
        <a href="${escapeHtml(params.invitationUrl)}" style="display:inline-block;background-color:#4F46E5;color:#FFFFFF;text-decoration:none;font-size:15px;font-weight:700;padding:13px 28px;border-radius:10px;">
          تفعيل حساب التاجر الآن
        </a>
      </div>
    `;
  } else if (params.decision === "APPROVED_RENEWAL") {
    subject = "RECALL | تم تأكيد تجديد الاشتراك بنجاح";
    bodyHtml = `
      <p style="font-size:14px;line-height:1.7;color:#334155;">
        تم التحقق من دفعة التجديد الخاصة بـ <strong>${escapeHtml(params.businessName)}</strong> وتمديد صلاحية اشتراكك بنجاح.
      </p>
    `;
  } else {
    subject = "RECALL | تعذر اعتماد طلب الدفع";
    bodyHtml = `
      <p style="font-size:14px;line-height:1.7;color:#334155;">
        لم نتمكن من اعتماد إيصال الدفع الخاص بـ <strong>${escapeHtml(params.businessName)}</strong> للسبب التالي:
      </p>
      <div style="margin:14px 0;padding:12px;border-radius:10px;background-color:#FEF2F2;border:1px solid #FECACA;color:#991B1B;font-size:13px;">
        ${escapeHtml(params.reason || "يرجى مراجعة بيانات التحويل وإعادة المحاولة.")}
      </div>
    `;
  }

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px 12px;background-color:#F8FAFC;font-family:Tahoma,Arial,sans-serif;color:#0F172A;direction:rtl;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background-color:#0F172A;padding:18px 24px;color:#FFFFFF;font-weight:700;">RECALL SAAS</td>
    </tr>
    <tr>
      <td style="padding:24px;">${bodyHtml}</td>
    </tr>
  </table>
</body>
</html>`;

  const res = await sendResendEmail({
    to: [params.toEmail],
    subject,
    html,
  });

  const admin = createSupabaseAdminClient();
  await admin.from("notification_logs").insert({
    payment_request_id: params.paymentRequestId,
    channel: "EMAIL",
    recipient_masked: maskEmail(params.toEmail),
    external_message_id: res.ok ? res.id : null,
    status: res.ok ? "SENT" : "FAILED",
    error_message: res.ok ? null : res.error.slice(0, 500),
  });

  return res.ok ? { delivered: true } : { delivered: false, error: res.error };
}
