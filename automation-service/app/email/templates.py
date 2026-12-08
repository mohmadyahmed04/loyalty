from html import escape
from typing import Any


def build_payment_review_email_subject(amount_egp: float | int = 300) -> str:
    amt = int(amount_egp) if float(amount_egp).is_integer() else amount_egp
    return f"RECALL | طلب اشتراك جديد - {amt} جنيه"


def build_payment_review_email_html(
    *,
    payment_request_id: str,
    merchant_name: str,
    business_name: str,
    merchant_email: str,
    merchant_phone: str,
    plan_name: str,
    amount_egp: float | int,
    currency: str,
    transaction_reference: str,
    transfer_date: str,
    submitted_at: str,
    status: str,
    review_url: str,
    approve_url: str | None = None,
    reject_url: str | None = None,
    duplicate_evidence_warning: bool = False,
    duplicate_reference_warning: bool = False,
) -> str:
    amt = int(amount_egp) if float(amount_egp).is_integer() else amount_egp
    warnings_html = ""
    if duplicate_evidence_warning or duplicate_reference_warning:
        badges = []
        if duplicate_evidence_warning:
            badges.append("تحذير أمني: صورة إيصال مكررة (SHA-256)")
        if duplicate_reference_warning:
            badges.append("تحذير أمني: رقم مرجع بنكي مكرر")
        joined = " • ".join(escape(b) for b in badges)
        warnings_html = f"""
        <div style="margin:16px 0;padding:12px 14px;border-radius:10px;background-color:#FEF2F2;border:1px solid #FECACA;color:#991B1B;font-size:13px;font-weight:700;">
          ⚠️ {joined}
        </div>
        """

    return f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{escape(build_payment_review_email_subject(amount_egp))}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#F8FAFC;font-family:Tahoma,Arial,sans-serif;color:#0F172A;direction:rtl;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background-color:#0F172A;padding:20px 24px;color:#FFFFFF;">
        <div style="font-size:12px;letter-spacing:1px;color:#A5B4FC;font-weight:700;">RECALL SAAS</div>
        <h1 style="margin:6px 0 0 0;font-size:20px;line-height:1.4;color:#FFFFFF;">طلب اشتراك جديد بانتظار المراجعة والتحقق</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 14px 0;font-size:14px;line-height:1.7;color:#334155;">
          تم استلام إيصال تحويل عبر <strong>InstaPay (01122380962)</strong>. يرجى التحقق من وصول المبلغ في حسابك البنكي قبل اعتماد التفعيل.
          <br />
          <span style="color:#64748B;font-size:12px;">ملاحظة أمنية: فتح هذا الرابط لا يعتمد الدفع تلقائياً؛ يلزم تسجيل الدخول كمدير منصة وتأكيد العملية يدوياً.</span>
        </p>

        {warnings_html}

        <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="border-collapse:collapse;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;font-size:13px;">
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;width:40%;">رقم طلب الدفع</td>
            <td style="font-family:monospace;font-weight:700;border-bottom:1px solid #E2E8F0;" dir="ltr">{escape(payment_request_id)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">اسم التاجر / المالك</td>
            <td style="font-weight:700;border-bottom:1px solid #E2E8F0;">{escape(merchant_name)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">اسم النشاط التجاري</td>
            <td style="font-weight:700;border-bottom:1px solid #E2E8F0;">{escape(business_name)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">البريد الإلكتروني</td>
            <td style="font-family:monospace;border-bottom:1px solid #E2E8F0;" dir="ltr">{escape(merchant_email or "—")}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">رقم الهاتف</td>
            <td style="font-family:monospace;border-bottom:1px solid #E2E8F0;" dir="ltr">{escape(merchant_phone or "—")}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">الباقة</td>
            <td style="font-weight:700;border-bottom:1px solid #E2E8F0;">{escape(plan_name)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">المبلغ المتوقع</td>
            <td style="font-weight:700;color:#059669;border-bottom:1px solid #E2E8F0;">{escape(str(amt))} {escape(currency)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">رقم المرجع البنكي المُرسل</td>
            <td style="font-family:monospace;font-weight:700;border-bottom:1px solid #E2E8F0;" dir="ltr">{escape(transaction_reference)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">تاريخ التحويل</td>
            <td style="border-bottom:1px solid #E2E8F0;" dir="ltr">{escape(transfer_date)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">وقت التقديم</td>
            <td style="border-bottom:1px solid #E2E8F0;" dir="ltr">{escape(submitted_at)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #E2E8F0;">الحالة الحالية</td>
            <td style="font-weight:700;border-bottom:1px solid #E2E8F0;" dir="ltr">{escape(status)}</td>
          </tr>
          <tr>
            <td style="color:#64748B;">رابط المراجعة الآمن</td>
            <td style="font-size:12px;word-break:break-all;" dir="ltr">{escape(review_url)}</td>
          </tr>
        </table>

        {f'''
        <div style="margin:24px 0 12px 0;text-align:center;">
          <a href="{escape(approve_url)}" style="display:inline-block;margin:4px;background-color:#059669;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:10px;">
            ✅ تأكيد وقبول الدفع
          </a>
          <a href="{escape(reject_url)}" style="display:inline-block;margin:4px;background-color:#DC2626;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:10px;">
            ❌ رفض الدفع
          </a>
        </div>
        ''' if approve_url and reject_url else ''}
        <div style="margin:8px 0 4px 0;text-align:center;">
          <a href="{escape(review_url)}" style="display:inline-block;background-color:#4F46E5;color:#FFFFFF;text-decoration:none;font-size:15px;font-weight:700;padding:13px 28px;border-radius:10px;">
            مراجعة طلب الدفع
          </a>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>
"""
