import hashlib
import hmac
import json
import sys
import time
from pathlib import Path
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.config import Settings
from app.main import app
from app.payments.service import dispatch_payment_approval_notification
from app.security import verify_internal_signature, verify_whatsapp_hub_signature
from app.whatsapp.webhook import process_whatsapp_webhook_event


def _make_settings() -> Settings:
    return Settings(
        database_url="postgresql://localhost/test",
        internal_service_secret="internal-test-secret-32-chars-minimum",
        whatsapp_access_token="wa-test-token",
        whatsapp_phone_number_id="1234567890",
        whatsapp_business_account_id="9876543210",
        whatsapp_app_secret="wa-app-secret-1234",
        whatsapp_verify_token="verify-token-xyz",
        whatsapp_payment_template_name="recall_payment_approval",
        admin_whatsapp_id="201122380962",
        app_base_url="http://localhost:3000",
        app_env="test",
    )


def _sign_hub(secret: str, body: bytes) -> str:
    digest = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def test_whatsapp_webhook_get_challenge(monkeypatch):
    monkeypatch.setenv("WHATSAPP_VERIFY_TOKEN", "verify-token-xyz")
    from app.config import get_settings

    get_settings.cache_clear()
    client = TestClient(app)

    ok_res = client.get(
        "/webhooks/whatsapp",
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "verify-token-xyz",
            "hub.challenge": "CHALLENGE_9988",
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.text == "CHALLENGE_9988"

    bad_res = client.get(
        "/webhooks/whatsapp",
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "wrong-token",
            "hub.challenge": "CHALLENGE_9988",
        },
    )
    assert bad_res.status_code == 403
    get_settings.cache_clear()


def test_whatsapp_hub_signature_and_internal_hmac():
    body = b'{"hello":"world"}'
    sig = _sign_hub("wa-app-secret-1234", body)
    assert verify_whatsapp_hub_signature("wa-app-secret-1234", body, sig) is True
    assert verify_whatsapp_hub_signature("wa-app-secret-1234", body, "sha256=deadbeef") is False
    assert verify_whatsapp_hub_signature("wa-app-secret-1234", body, None) is False

    ts = str(int(time.time()))
    internal_msg = f"{ts}.".encode("utf-8") + body
    internal_sig = hmac.new(
        b"internal-test-secret-32-chars-minimum", internal_msg, hashlib.sha256
    ).hexdigest()
    assert (
        verify_internal_signature(
            "internal-test-secret-32-chars-minimum",
            ts,
            body,
            f"sha256={internal_sig}",
        )
        is True
    )
    assert (
        verify_internal_signature(
            "internal-test-secret-32-chars-minimum",
            str(int(time.time()) - 900),
            body,
            f"sha256={internal_sig}",
        )
        is False
    )


class FakeWebhookRepo:
    def __init__(self):
        self.seen_messages: set[str] = set()
        self.decisions: list[dict] = []

    def record_inbound_message_once(self, message_id: str, sender: str, payload: dict) -> bool:
        if message_id in self.seen_messages:
            return False
        self.seen_messages.add(message_id)
        return True

    def process_decision(
        self,
        *,
        token_digest: str,
        admin_whatsapp_id: str,
        invitation_token_digest: str,
    ) -> dict:
        self.decisions.append(
            {
                "token_digest": token_digest,
                "admin_whatsapp_id": admin_whatsapp_id,
                "invitation_token_digest": invitation_token_digest,
            }
        )
        return {"status": "APPROVED", "payment_request_id": "pr-1"}


@pytest.mark.anyio
async def test_whatsapp_rejects_forged_signature_unauthorized_sender_plain_text_and_replay():
    settings = _make_settings()
    repo = FakeWebhookRepo()

    valid_button_payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "messages": [
                                {
                                    "id": "wamid.1001",
                                    "from": "201122380962",
                                    "type": "interactive",
                                    "interactive": {
                                        "button_reply": {
                                            "id": "APPROVE:tok_secure_1234567890abcdef"
                                        }
                                    },
                                }
                            ]
                        }
                    }
                ]
            }
        ]
    }
    raw_valid = json.dumps(valid_button_payload).encode("utf-8")

    # 1. Forged signature -> 401
    with pytest.raises(HTTPException) as exc1:
        await process_whatsapp_webhook_event(
            raw_valid, "sha256=0000", settings=settings, repo=repo
        )
    assert exc1.value.status_code == 401

    # 2. Unauthorized sender -> 403
    unauth_payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "messages": [
                                {
                                    "id": "wamid.1002",
                                    "from": "201099999999",
                                    "type": "interactive",
                                    "interactive": {
                                        "button_reply": {
                                            "id": "APPROVE:tok_secure_1234567890abcdef"
                                        }
                                    },
                                }
                            ]
                        }
                    }
                ]
            }
        ]
    }
    raw_unauth = json.dumps(unauth_payload).encode("utf-8")
    with pytest.raises(HTTPException) as exc2:
        await process_whatsapp_webhook_event(
            raw_unauth,
            _sign_hub(settings.whatsapp_app_secret, raw_unauth),
            settings=settings,
            repo=repo,
        )
    assert exc2.value.status_code == 403

    # 3. Raw plain text "تم" -> 400 (never auto-approves)
    plain_payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "messages": [
                                {
                                    "id": "wamid.1003",
                                    "from": "201122380962",
                                    "type": "text",
                                    "text": {"body": "تم"},
                                }
                            ]
                        }
                    }
                ]
            }
        ]
    }
    raw_plain = json.dumps(plain_payload).encode("utf-8")
    with pytest.raises(HTTPException) as exc3:
        await process_whatsapp_webhook_event(
            raw_plain,
            _sign_hub(settings.whatsapp_app_secret, raw_plain),
            settings=settings,
            repo=repo,
        )
    assert exc3.value.status_code == 400

    # 4. Valid signed authorized button -> 200, then replay -> 409
    sig_valid = _sign_hub(settings.whatsapp_app_secret, raw_valid)
    res = await process_whatsapp_webhook_event(
        raw_valid, sig_valid, settings=settings, repo=repo
    )
    assert res["ok"] is True
    assert len(repo.decisions) == 1

    with pytest.raises(HTTPException) as exc4:
        await process_whatsapp_webhook_event(
            raw_valid, sig_valid, settings=settings, repo=repo
        )
    assert exc4.value.status_code == 409


class FakeNotificationRepo:
    def __init__(self):
        self.tokens_stored = None
        self.succeeded = False
        self.failed_errors: list[str] = []

    def get_payment_request_details(self, payment_request_id: str) -> dict:
        return {
            "payment_request_id": payment_request_id,
            "purpose": "INITIAL_SUBSCRIPTION",
            "plan_code": "starter",
            "expected_amount": 300,
            "transaction_reference": "IP-998877",
            "transfer_date": "2026-12-08",
            "sender_name": "Ahmed",
            "status": "PENDING_VERIFICATION",
            "business_name": "Mood Coffee",
            "merchant_name": "Ahmed",
        }

    def store_approval_tokens(
        self, payment_request_id, admin_whatsapp_id, token_digests, expires_at
    ):
        self.tokens_stored = token_digests

    def mark_job_succeeded(self, payment_request_id, external_message_id):
        self.succeeded = True

    def mark_job_failed(self, payment_request_id, error_message):
        self.failed_errors.append(error_message)


class FailingWhatsAppClient:
    is_configured = True

    async def send_message(self, payload: dict) -> dict:
        raise RuntimeError("Meta 503 temporary outage")


@pytest.mark.anyio
async def test_whatsapp_failure_marks_job_failed_without_approving():
    repo = FakeNotificationRepo()
    res = await dispatch_payment_approval_notification(
        "pr-test-1",
        repo=repo,
        wa_client=FailingWhatsAppClient(),
        settings=_make_settings(),
    )
    assert res["ok"] is False
    assert repo.succeeded is False
    assert len(repo.failed_errors) == 1
    assert "Meta 503" in repo.failed_errors[0]
    assert repo.tokens_stored is not None
    assert set(repo.tokens_stored.keys()) == {"APPROVE", "REJECT", "REVIEW_LATER"}
