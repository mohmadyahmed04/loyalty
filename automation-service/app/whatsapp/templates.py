from typing import Any


def build_payment_approval_text(
    payment_request_id: str,
    merchant_name: str,
    business_name: str,
    plan_name: str,
    amount_egp: float | int,
    transaction_reference: str,
    transfer_date: str,
    review_url: str | None = None,
) -> str:
    body = (
        "طلب اشتراك جديد في RECALL\n\n"
        f"رقم الطلب: {payment_request_id}\n"
        f"اسم التاجر: {merchant_name}\n"
        f"اسم المحل: {business_name}\n"
        f"الباقة: {plan_name}\n"
        f"المبلغ المطلوب: {int(amount_egp) if float(amount_egp).is_integer() else amount_egp} جنيه\n"
        f"الرقم المرجعي المقدم: {transaction_reference}\n"
        f"تاريخ التحويل: {transfer_date}\n\n"
        "برجاء التأكد من وصول المبلغ لحسابك قبل الموافقة."
    )
    if review_url:
        body += f"\n\nرابط المراجعة الآمن: {review_url}"
    return body


def build_interactive_payment_payload(
    to_whatsapp_id: str,
    message_text: str,
    approve_token: str,
    reject_token: str,
    review_later_token: str,
) -> dict[str, Any]:
    return {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": to_whatsapp_id,
        "type": "interactive",
        "interactive": {
            "type": "button",
            "body": {"text": message_text[:1024]},
            "action": {
                "buttons": [
                    {
                        "type": "reply",
                        "reply": {
                            "id": f"APPROVE:{approve_token}",
                            "title": "تم استلام المبلغ",
                        },
                    },
                    {
                        "type": "reply",
                        "reply": {
                            "id": f"REJECT:{reject_token}",
                            "title": "رفض التحويل",
                        },
                    },
                    {
                        "type": "reply",
                        "reply": {
                            "id": f"REVIEW_LATER:{review_later_token}",
                            "title": "مراجعة لاحقًا",
                        },
                    },
                ]
            },
        },
    }
