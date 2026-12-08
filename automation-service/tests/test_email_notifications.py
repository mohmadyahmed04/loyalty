import sys
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.config import Settings
from app.email.templates import (
    build_payment_review_email_html,
    build_payment_review_email_subject,
)
from app.main import app
from app.payments.service import dispatch_payment_approval_notification


def _make_email_settings(*, resend_key: str = "re_test_key") -> Settings:
    return Settings(
        database_url="postgresql://localhost/test",
        internal_service_secret="internal-test-secret-32-chars-minimum",
        email_provider="resend",
        resend_api_key=resend_key,
        admin_email="mohmadyahmed04@gmail.com",
        email_from="onboarding@resend.dev",
        whatsapp_enabled=False,
        app_base_url="https://recall.example.com",
        app_env="test",
    )


class FakeEmailNotificationRepo:
    def __init__(self, status: str = "PENDING_VERIFICATION"):
        self.status = status
        self.succeeded_ids: list[str | None] = []
        self.failed_errors: list[str] = []

    def get_payment_request_details(self, payment_request_id: str) -> dict:
        return {
            "payment_request_id": payment_request_id,
            "purpose": "INITIAL_SUBSCRIPTION",
            "plan_code": "starter",
            "expected_amount": 300,
            "currency": "EGP",
            "transaction_reference": "IP-2026-5544",
            "transfer_date": "2026-12-08",
            "submitted_at": "2026-12-08T01:00:00Z",
            "sender_name": "Ahmed Hassan",
            "status": self.status,
            "duplicate_evidence_warning": True,
            "duplicate_reference_warning": False,
            "business_name": "Cairo Roasters",
            "merchant_name": "Ahmed Hassan",
            "merchant_email": "ahmed@roasters.eg",
            "merchant_phone": "+2010****678",
        }

    def mark_job_succeeded(
        self, payment_request_id: str, recipient_masked: str, external_message_id: str | None
    ) -> None:
        self.succeeded_ids.append(external_message_id)

    def mark_job_failed(
        self, payment_request_id: str, recipient_masked: str, error_message: str
    ) -> None:
        self.failed_errors.append(error_message)


class SuccessEmailClient:
    is_configured = True

    def __init__(self):
        self.sent: list[dict] = []

    async def send_email(self, *, to: list[str], subject: str, html: str) -> dict:
        self.sent.append({"to": to, "subject": subject, "html": html})
        return {"id": "email_msg_123456"}


class FailingEmailClient:
    is_configured = True

    async def send_email(self, *, to: list[str], subject: str, html: str) -> dict:
        raise RuntimeError("Resend 502 temporary outage")


def test_email_template_contains_required_arabic_rtl_fields():
    subject = build_payment_review_email_subject(300)
    assert subject == "RECALL | طلب اشتراك جديد - 300 جنيه"

    html = build_payment_review_email_html(
        payment_request_id="req-uuid-123",
        merchant_name="Ahmed Hassan",
        business_name="Cairo Roasters",
        merchant_email="ahmed@roasters.eg",
        merchant_phone="+2010****678",
        plan_name="Starter",
        amount_egp=300,
        currency="EGP",
        transaction_reference="IP-2026-5544",
        transfer_date="2026-12-08",
        submitted_at="2026-12-08T01:00:00Z",
        status="PENDING_VERIFICATION",
        review_url="https://recall.example.com/admin/payments?requestId=req-uuid-123",
        duplicate_evidence_warning=True,
        duplicate_reference_warning=False,
    )
    assert 'dir="rtl"' in html
    assert "مراجعة طلب الدفع" in html
    assert "https://recall.example.com/admin/payments?requestId=req-uuid-123" in html
    assert "IP-2026-5544" in html
    assert "01122380962" in html
    assert "صورة إيصال مكررة" in html


@pytest.mark.anyio
async def test_email_notification_success_without_whatsapp_credentials():
    repo = FakeEmailNotificationRepo()
    client = SuccessEmailClient()
    res = await dispatch_payment_approval_notification(
        "req-uuid-123",
        repo=repo,
        email_client=client,
        settings=_make_email_settings(),
    )
    assert res["ok"] is True
    assert res["provider_message_id"] == "email_msg_123456"
    assert repo.succeeded_ids == ["email_msg_123456"]
    assert client.sent[0]["to"] == ["mohmadyahmed04@gmail.com"]
    assert client.sent[0]["subject"] == "RECALL | طلب اشتراك جديد - 300 جنيه"


@pytest.mark.anyio
async def test_email_failure_marks_job_failed_without_approving():
    repo = FakeEmailNotificationRepo()
    res = await dispatch_payment_approval_notification(
        "req-uuid-123",
        repo=repo,
        email_client=FailingEmailClient(),
        settings=_make_email_settings(),
    )
    assert res["ok"] is False
    assert res["queued_for_retry"] is True
    assert len(repo.failed_errors) == 1
    assert "Resend 502" in repo.failed_errors[0]


def test_whatsapp_webhook_disabled_in_mvp(monkeypatch):
    monkeypatch.setenv("WHATSAPP_ENABLED", "false")
    from app.config import get_settings

    get_settings.cache_clear()
    client = TestClient(app)
    res = client.get(
        "/webhooks/whatsapp",
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "anything",
            "hub.challenge": "1234",
        },
    )
    assert res.status_code == 404
    get_settings.cache_clear()
