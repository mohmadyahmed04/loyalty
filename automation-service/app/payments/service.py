from datetime import datetime, timedelta, timezone
import json
from typing import Any, Protocol
from app.config import Settings, get_settings
from app.database import get_db_connection
from app.jobs.retry import compute_backoff_next_retry
from app.security import generate_secure_token, sha256_hex
from app.whatsapp.client import WhatsAppClient
from app.whatsapp.templates import (
    build_interactive_payment_payload,
    build_payment_approval_text,
)


class NotificationRepo(Protocol):
    def get_payment_request_details(self, payment_request_id: str) -> dict[str, Any] | None: ...
    def store_approval_tokens(
        self,
        payment_request_id: str,
        admin_whatsapp_id: str,
        token_digests: dict[str, str],
        expires_at: datetime,
    ) -> None: ...
    def mark_job_succeeded(self, payment_request_id: str, external_message_id: str | None) -> None: ...
    def mark_job_failed(self, payment_request_id: str, error_message: str) -> None: ...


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
                      pr.transaction_reference,
                      pr.transfer_date::text,
                      pr.sender_name,
                      pr.status,
                      COALESCE(o.name, ma.business_name, 'Merchant') AS business_name,
                      COALESCE(ma.owner_name, pr.sender_name) AS merchant_name
                    FROM public.payment_requests pr
                    LEFT JOIN public.merchant_applications ma ON ma.id = pr.application_id
                    LEFT JOIN public.organizations o ON o.id = pr.organization_id
                    WHERE pr.id = %s
                    """,
                    (payment_request_id,),
                )
                return cur.fetchone()

    def store_approval_tokens(
        self,
        payment_request_id: str,
        admin_whatsapp_id: str,
        token_digests: dict[str, str],
        expires_at: datetime,
    ) -> None:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                for action, digest in token_digests.items():
                    cur.execute(
                        """
                        INSERT INTO public.payment_approval_tokens (
                          payment_request_id, token_digest, action, admin_whatsapp_id, expires_at
                        )
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        (payment_request_id, digest, action, admin_whatsapp_id, expires_at),
                    )
            conn.commit()

    def mark_job_succeeded(
        self, payment_request_id: str, external_message_id: str | None
    ) -> None:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE public.notification_jobs
                    SET status = 'SUCCEEDED', completed_at = now(), attempts = attempts + 1, last_error = NULL
                    WHERE payment_request_id = %s AND job_type = 'WHATSAPP_PAYMENT_APPROVAL'
                    """,
                    (payment_request_id,),
                )
                cur.execute(
                    """
                    UPDATE public.payment_requests
                    SET whatsapp_delivery_status = 'SENT'
                    WHERE id = %s
                    """,
                    (payment_request_id,),
                )
                cur.execute(
                    """
                    INSERT INTO public.notification_logs (
                      payment_request_id, channel, recipient_masked, external_message_id, status
                    )
                    VALUES (%s, 'WHATSAPP', 'ADMIN', %s, 'SENT')
                    """,
                    (payment_request_id, external_message_id),
                )
            conn.commit()

    def mark_job_failed(self, payment_request_id: str, error_message: str) -> None:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT attempts, max_attempts FROM public.notification_jobs
                    WHERE payment_request_id = %s AND job_type = 'WHATSAPP_PAYMENT_APPROVAL'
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
                    WHERE payment_request_id = %s AND job_type = 'WHATSAPP_PAYMENT_APPROVAL'
                    """,
                    (new_status, attempts, next_retry, error_message[:500], payment_request_id),
                )
                cur.execute(
                    """
                    UPDATE public.payment_requests
                    SET whatsapp_delivery_status = 'FAILED'
                    WHERE id = %s
                    """,
                    (payment_request_id,),
                )
                cur.execute(
                    """
                    INSERT INTO public.notification_logs (
                      payment_request_id, channel, recipient_masked, status, error_message
                    )
                    VALUES (%s, 'WHATSAPP', 'ADMIN', 'FAILED', %s)
                    """,
                    (payment_request_id, error_message[:500]),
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
    wa_client: WhatsAppClient | None = None,
    settings: Settings | None = None,
) -> dict[str, Any]:
    cfg = settings or get_settings()
    repository = repo or PostgresNotificationRepo()
    client = wa_client or WhatsAppClient(cfg)

    details = repository.get_payment_request_details(payment_request_id)
    if not details:
        return {"ok": False, "error": "PAYMENT_REQUEST_NOT_FOUND"}

    if details["status"] not in ("PENDING_VERIFICATION", "SUBMITTED"):
        return {"ok": True, "skipped": True, "reason": "ALREADY_PROCESSED"}

    if not client.is_configured:
        repository.mark_job_failed(payment_request_id, "WhatsApp Cloud API not configured")
        return {"ok": False, "queued_for_retry": True, "error": "WHATSAPP_NOT_CONFIGURED"}

    approve_tok = generate_secure_token(24)
    reject_tok = generate_secure_token(24)
    later_tok = generate_secure_token(24)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=cfg.approval_token_ttl_hours)

    repository.store_approval_tokens(
        payment_request_id,
        cfg.admin_whatsapp_id,
        {
            "APPROVE": sha256_hex(approve_tok),
            "REJECT": sha256_hex(reject_tok),
            "REVIEW_LATER": sha256_hex(later_tok),
        },
        expires_at,
    )

    msg_text = build_payment_approval_text(
        payment_request_id=payment_request_id,
        merchant_name=details["merchant_name"],
        business_name=details["business_name"],
        plan_name="Starter" if details["plan_code"] == "starter" else details["plan_code"],
        amount_egp=details["expected_amount"],
        transaction_reference=details["transaction_reference"],
        transfer_date=details["transfer_date"],
        review_url=f"{cfg.app_base_url.rstrip('/')}/admin/payments",
    )
    payload = build_interactive_payment_payload(
        to_whatsapp_id=cfg.admin_whatsapp_id,
        message_text=msg_text,
        approve_token=approve_tok,
        reject_token=reject_tok,
        review_later_token=later_tok,
    )

    try:
        wa_resp = await client.send_message(payload)
        ext_id = ((wa_resp.get("messages") or [{}])[0]).get("id")
        repository.mark_job_succeeded(payment_request_id, ext_id)
        return {"ok": True, "external_message_id": ext_id}
    except Exception as exc:
        # Failure to notify NEVER auto-approves or drops pending verification state!
        repository.mark_job_failed(payment_request_id, str(exc))
        return {"ok": False, "queued_for_retry": True, "error": str(exc)}
