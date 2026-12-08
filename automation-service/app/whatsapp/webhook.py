import json
from typing import Any, Protocol
from fastapi import APIRouter, Header, HTTPException, Query, Request, Response
from app.config import Settings, get_settings
from app.database import get_db_connection
from app.security import generate_secure_token, sha256_hex, verify_whatsapp_hub_signature
from app.whatsapp.verification import extract_authorized_button_action

router = APIRouter(prefix="/webhooks", tags=["whatsapp"])


class WebhookDecisionRepo(Protocol):
    def record_inbound_message_once(
        self, message_id: str, sender: str, payload: dict[str, Any]
    ) -> bool: ...
    def process_decision(
        self,
        *,
        token_digest: str,
        admin_whatsapp_id: str,
        invitation_token_digest: str,
    ) -> dict[str, Any]: ...


class PostgresWebhookDecisionRepo:
    def record_inbound_message_once(
        self, message_id: str, sender: str, payload: dict[str, Any]
    ) -> bool:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.whatsapp_inbound_events (
                      message_id, sender_whatsapp_id, payload, processed_status
                    )
                    VALUES (%s, %s, %s::jsonb, 'RECEIVED')
                    ON CONFLICT (message_id) DO NOTHING
                    RETURNING id
                    """,
                    (message_id, sender, json.dumps(payload)),
                )
                row = cur.fetchone()
            conn.commit()
            return row is not None

    def process_decision(
        self,
        *,
        token_digest: str,
        admin_whatsapp_id: str,
        invitation_token_digest: str,
    ) -> dict[str, Any]:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT public.automation_process_whatsapp_decision(
                      %s, %s, NULL, NULL, %s
                    ) AS result
                    """,
                    (token_digest, admin_whatsapp_id, invitation_token_digest),
                )
                row = cur.fetchone()
            conn.commit()
            return row["result"] if row else {}


@router.get("/whatsapp")
def verify_whatsapp_webhook(
    hub_mode: str | None = Query(default=None, alias="hub.mode"),
    hub_verify_token: str | None = Query(default=None, alias="hub.verify_token"),
    hub_challenge: str | None = Query(default=None, alias="hub.challenge"),
):
    settings = get_settings()
    if not settings.whatsapp_enabled:
        raise HTTPException(status_code=404, detail="WhatsApp automation is disabled")
    if (
        hub_mode == "subscribe"
        and settings.whatsapp_verify_token
        and hub_verify_token == settings.whatsapp_verify_token
        and hub_challenge is not None
    ):
        return Response(content=hub_challenge, media_type="text/plain")
    raise HTTPException(status_code=403, detail="Webhook verification failed")


async def process_whatsapp_webhook_event(
    raw_body: bytes,
    signature_header: str | None,
    *,
    settings: Settings | None = None,
    repo: WebhookDecisionRepo | None = None,
) -> dict[str, Any]:
    cfg = settings or get_settings()
    if not verify_whatsapp_hub_signature(cfg.whatsapp_app_secret, raw_body, signature_header):
        raise HTTPException(status_code=401, detail="Invalid X-Hub-Signature-256")

    payload = json.loads(raw_body.decode("utf-8"))
    try:
        parsed = extract_authorized_button_action(payload, cfg.admin_whatsapp_id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not parsed:
        return {"ok": True, "ignored": True}

    repository = repo or PostgresWebhookDecisionRepo()
    is_new_msg = repository.record_inbound_message_once(
        parsed.message_id, parsed.sender_whatsapp_id, payload
    )
    if not is_new_msg:
        raise HTTPException(status_code=409, detail="REPLAYED_WHATSAPP_MESSAGE")

    raw_invite_token = generate_secure_token(28)
    result = repository.process_decision(
        token_digest=sha256_hex(parsed.raw_token),
        admin_whatsapp_id=parsed.sender_whatsapp_id,
        invitation_token_digest=sha256_hex(raw_invite_token),
    )
    return {"ok": True, "decision": result}


@router.post("/whatsapp")
async def receive_whatsapp_webhook(
    request: Request,
    x_hub_signature_256: str | None = Header(default=None),
):
    raw_body = await request.body()
    return await process_whatsapp_webhook_event(raw_body, x_hub_signature_256)
