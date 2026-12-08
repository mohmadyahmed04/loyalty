import json
from typing import Any, Protocol
from app.config import Settings, get_settings
from app.database import get_db_connection
from app.email.client import ResendClient
from app.email.templates import (
    build_payment_review_email_html,
    build_payment_review_email_subject,
)
from app.jobs.retry import compute_backoff_next_retry


class NotificationRepo(Protocol):
    def get_payment_request_details(self, payment_request_id: str) -> dict[str, Any] | None: ...
    def mark_job_succeeded(
        self, payment_request_id: str, recipient_masked: str, external_message_id: str | None
    ) -> None: ...
    def mark_job_failed(
        self, payment_request_id: str, recipient_masked: str, error_message: str
    ) -> None: ...


def mask_email(email: str) -> str:
    if "@" not in email:
        return "ADMIN"
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        return f"{local[:1]}***@{domain}"
    return f"{local[:2]}***@{domain}"


class PostgresNotificationRepo:
    def get_payment_request_details(self, payment_request_id: str) -> dict[str, Any] | None:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                      pr.id::text AS payment_request_id,
                      pr.purpose,
                      pr.plan_code,
                      pr.expected_amount,
                      pr.currency,
                      pr.transaction_reference,
                      pr.transfer_date::text,
                      pr.created_at::text AS submitted_at,
                      pr.sender_name,
                      pr.status,
                      pr.duplicate_evidence_warning,
                      pr.duplicate_reference_warning,
                      COALESCE(o.name, ma.business_name, 'Merchant') AS business_name,
                      COALESCE(ma.owner_name, pr.sender_name) AS merchant_name,
                      COALESCE(ma.email, 'Existing Merchant') AS merchant_email,
                      COALESCE(ma.phone_masked, '') AS merchant_phone
                    FROM public.payment_requests pr
                    LEFT JOIN public.merchant_applications ma ON ma.id = pr.application_id
                    LEFT JOIN public.organizations o ON o.id = pr.organization_id
                    WHERE pr.id = %s
                    """,
                    (payment_request_id,),
                )
                return cur.fetchone()

    def mark_job_succeeded(
        self, payment_request_id: str, recipient_masked: str, external_message_id: str | None
    ) -> None:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE public.notification_jobs
                    SET status = 'SUCCEEDED', completed_at = now(), attempts = attempts + 1, last_error = NULL
                    WHERE payment_request_id = %s AND job_type = 'EMAIL_PAYMENT_APPROVAL'
                    """,
                    (payment_request_id,),
                )
                cur.execute(
                    """
                    UPDATE public.payment_requests
                    SET email_delivery_status = 'SENT',
                        email_provider_message_id = %s,
                        email_last_error = NULL
                    WHERE id = %s
                    """,
                    (external_message_id, payment_request_id),
                )
                cur.execute(
                    """
                    INSERT INTO public.notification_logs (
                      payment_request_id, channel, recipient_masked, external_message_id, status
                    )
                    VALUES (%s, 'EMAIL', %s, %s, 'SENT')
                    """,
                    (payment_request_id, recipient_masked, external_message_id),
                )
            conn.commit()

    def mark_job_failed(
        self, payment_request_id: str, recipient_masked: str, error_message: str
    ) -> None:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT attempts, max_attempts FROM public.notification_jobs
                    WHERE payment_request_id = %s AND job_type = 'EMAIL_PAYMENT_APPROVAL'
                    LIMIT 1
                    """,
                    (payment_request_id,),
                )
                row = cur.fetchone()
                attempts = (row["attempts"] if row else 0) + 1
                max_attempts = row["max_attempts"] if row else 5
                new_status = "DEAD_LETTER" if attempts >= max_attempts else "FAILED"
                next_retry = compute_backoff_next_retry(attempts)

                cur.execute(
                    """
                    UPDATE public.notification_jobs
                    SET status = %s, attempts = %s, next_retry_at = %s, last_error = %s
                    WHERE payment_request_id = %s AND job_type = 'EMAIL_PAYMENT_APPROVAL'
                    """,
                    (new_status, attempts, next_retry, error_message[:500], payment_request_id),
                )
                cur.execute(
                    """
                    UPDATE public.payment_requests
                    SET email_delivery_status = 'FAILED',
                        email_last_error = %s
                    WHERE id = %s
                    """,
                    (error_message[:500], payment_request_id),
                )
                cur.execute(
                    """
                    INSERT INTO public.notification_logs (
                      payment_request_id, channel, recipient_masked, status, error_message
                    )
                    VALUES (%s, 'EMAIL', %s, 'FAILED', %s)
                    """,
                    (payment_request_id, recipient_masked, error_message[:500]),
                )
                cur.execute(
                    """
                    INSERT INTO public.webhook_events (
                      event_type, idempotency_key, payload, delivery_status
                    )
                    VALUES (
                      'payment.notification_failed',
                      %s,
                      %s::jsonb,
                      'PENDING'
                    )
                    ON CONFLICT (idempotency_key) DO NOTHING
                    """,
                    (
                        f"payment.notification_failed:{payment_request_id}:{attempts}",
                        json.dumps({"payment_request_id": payment_request_id, "error": error_message[:200]}),
                    ),
                )
            conn.commit()


async def dispatch_payment_approval_notification(
    payment_request_id: str,
    *,
    repo: NotificationRepo | None = None,
    email_client: ResendClient | None = None,
    settings: Settings | None = None,
) -> dict[str, Any]:
    cfg = settings or get_settings()
    repository = repo or PostgresNotificationRepo()
    client = email_client or ResendClient(cfg)
    recipient_masked = mask_email(cfg.admin_email)

    details = repository.get_payment_request_details(payment_request_id)
    if not details:
        return {"ok": False, "error": "PAYMENT_REQUEST_NOT_FOUND"}

    if details["status"] not in ("PENDING_VERIFICATION", "SUBMITTED", "CORRECTION_REQUIRED"):
        return {"ok": True, "skipped": True, "reason": "ALREADY_PROCESSED"}

    if not client.is_configured:
        repository.mark_job_failed(
            payment_request_id, recipient_masked, "Resend email credentials not configured"
        )
        return {"ok": False, "queued_for_retry": True, "error": "EMAIL_NOT_CONFIGURED"}

    review_url = f"{cfg.app_base_url.rstrip('/')}/admin/payments?requestId={payment_request_id}"
    approve_url = review_url
    reject_url = review_url
    subject = build_payment_review_email_subject(details["expected_amount"])
    html = build_payment_review_email_html(
        payment_request_id=payment_request_id,
        merchant_name=details["merchant_name"],
        business_name=details["business_name"],
        merchant_email=details.get("merchant_email", ""),
        merchant_phone=details.get("merchant_phone", ""),
        plan_name="Starter" if details["plan_code"] == "starter" else details["plan_code"],
        amount_egp=details["expected_amount"],
        currency=details.get("currency", "EGP"),
        transaction_reference=details["transaction_reference"],
        transfer_date=details["transfer_date"],
        submitted_at=details.get("submitted_at", ""),
        status=details["status"],
        review_url=review_url,
        approve_url=approve_url,
        reject_url=reject_url,
        duplicate_evidence_warning=bool(details.get("duplicate_evidence_warning")),
        duplicate_reference_warning=bool(details.get("duplicate_reference_warning")),
    )

    try:
        res = await client.send_email(
            to=[cfg.admin_email.strip()],
            subject=subject,
            html=html,
        )
        ext_id = res.get("id")
        repository.mark_job_succeeded(payment_request_id, recipient_masked, ext_id)
        return {"ok": True, "provider_message_id": ext_id}
    except Exception as exc:
        # Failure to notify NEVER auto-approves or drops pending verification state!
        repository.mark_job_failed(payment_request_id, recipient_masked, str(exc))
        return {"ok": False, "queued_for_retry": True, "error": str(exc)}
