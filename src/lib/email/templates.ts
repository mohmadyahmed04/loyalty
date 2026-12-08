function escapeHtml(val: string): string {
  return val
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildMerchantDecisionEmailContent(params: {
  businessName: string;
  decision: "APPROVED_INVITE" | "APPROVED_RENEWAL" | "REJECTED";
  invitationUrl?: string | null;
  reason?: string | null;
  baseUrl?: string | null;
}): { subject: string; html: string; text: string } {
  let subject = "Recall | تحديث بخصوص طلب الاشتراك";
  let bodyHtml = "";
  let text = "";
  const cleanBase = (params.baseUrl || "").replace(/\/+$/, "");
  const logoImgHtml = cleanBase
    ? `<img src="${escapeHtml(cleanBase)}/brand/recall-logo.png" alt="Recall" width="40" height="40" style="display:inline-block;vertical-align:middle;border-radius:8px;background:#FFFFFF;padding:3px;margin-left:10px;" />`
    : "";

  if (params.decision === "APPROVED_INVITE" && params.invitationUrl) {
    subject = "RECALL | تم تأكيد اشتراكك بنجاح";
    bodyHtml = `
      <p style="font-size:17px;font-weight:700;line-height:1.7;color:#142431;margin:0 0 12px;">
        أهلاً بيك في RECALL.
      </p>
      <p style="font-size:14px;line-height:1.8;color:#334155;margin:0 0 10px;">
        تم تأكيد استلام اشتراكك بقيمة 300 جنيه لمتجر <strong>${escapeHtml(params.businessName)}</strong> (باقة Starter).
      </p>
      <p style="font-size:14px;line-height:1.8;color:#334155;margin:0 0 18px;">
        اضغط على الزر التالي لإنشاء حسابك وتفعيل برنامج الولاء الخاص بمحلك.
      </p>
      <div style="margin:24px 0;text-align:center;">
        <a href="${escapeHtml(params.invitationUrl)}" style="display:inline-block;background-color:#123E5C;color:#FFFFFF;text-decoration:none;font-size:15px;font-weight:700;padding:13px 28px;border-radius:10px;border-bottom:3px solid #E4AD45;">
          إنشاء حسابي وتفعيل الاشتراك
        </a>
      </div>
      <p style="font-size:12px;line-height:1.7;color:#64748B;margin:0;">
        الرابط صالح لمرة واحدة فقط وينتهي خلال 7 أيام. لو الزر لا يعمل، انسخ الرابط التالي وافتحه في المتصفح:
        <br />
        <span style="direction:ltr;display:inline-block;word-break:break-all;color:#123E5C;">${escapeHtml(params.invitationUrl)}</span>
      </p>
    `;
    text = [
      "أهلاً بيك في RECALL.",
      `تم تأكيد استلام اشتراكك بقيمة 300 جنيه لمتجر ${params.businessName} (باقة Starter).`,
      "اضغط على الرابط التالي لإنشاء حسابك وتفعيل برنامج الولاء الخاص بمحلك:",
      params.invitationUrl,
      "(الرابط صالح لمرة واحدة فقط)",
    ].join("\n\n");
  } else if (params.decision === "APPROVED_RENEWAL") {
    subject = "RECALL | تم تأكيد تجديد الاشتراك بنجاح";
    bodyHtml = `
      <p style="font-size:14px;line-height:1.7;color:#334155;">
        تم التحقق من دفعة التجديد الخاصة بـ <strong>${escapeHtml(params.businessName)}</strong> وتمديد صلاحية اشتراكك بنجاح.
      </p>
    `;
    text = `تم التحقق من دفعة التجديد الخاصة بـ ${params.businessName} وتمديد صلاحية اشتراكك بنجاح.`;
  } else {
    subject = "RECALL | تعذر اعتماد طلب الدفع";
    const reasonText = params.reason || "يرجى مراجعة بيانات التحويل وإعادة المحاولة.";
    bodyHtml = `
      <p style="font-size:14px;line-height:1.7;color:#334155;">
        لم نتمكن من اعتماد إيصال الدفع الخاص بـ <strong>${escapeHtml(params.businessName)}</strong> للسبب التالي:
      </p>
      <div style="margin:14px 0;padding:12px;border-radius:10px;background-color:#FEF2F2;border:1px solid #FECACA;color:#DC3545;font-size:13px;">
        ${escapeHtml(reasonText)}
      </div>
    `;
    text = `لم نتمكن من اعتماد إيصال الدفع الخاص بـ ${params.businessName}.\nالسبب: ${reasonText}`;
  }

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:24px 12px;background-color:#F8F9FB;font-family:Cairo,Tahoma,Arial,sans-serif;color:#142431;direction:rtl;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background-color:#123E5C;padding:18px 24px;color:#FFFFFF;border-bottom:3px solid #E4AD45;">
        ${logoImgHtml}<span style="font-size:18px;font-weight:800;vertical-align:middle;letter-spacing:-0.3px;">Recall</span>
        <span style="display:block;font-size:11px;color:#E4AD45;margin-top:4px;">كل زيارة بداية لزيارة تانية • Every Visit Matters</span>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">${bodyHtml}</td>
    </tr>
    <tr>
      <td style="padding:14px 24px;background-color:#F8F9FB;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B;">
        Recall — منصة الاحتفاظ بالعملاء وبرامج الولاء الرقمية
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}
