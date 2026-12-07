from dataclasses import dataclass
from typing import Any, Optional

PERMITTED_ACTIONS = {"APPROVE", "REJECT", "REVIEW_LATER"}


@dataclass(frozen=True)
class ParsedButtonAction:
    action: str
    raw_token: str
    message_id: str
    sender_whatsapp_id: str


def extract_authorized_button_action(
    payload: dict[str, Any],
    authorized_admin_whatsapp_id: str,
) -> Optional[ParsedButtonAction]:
    """
    Strictly extracts interactive quick-reply button responses from Meta webhook JSON.
    Rejects unrestricted plain text (e.g. 'تم') and unauthorized senders.
    """
    if not authorized_admin_whatsapp_id:
        return None

    entries = payload.get("entry") or []
    for entry in entries:
        for change in entry.get("changes") or []:
            value = change.get("value") or {}
            for msg in value.get("messages") or []:
                msg_id = str(msg.get("id") or "").strip()
                sender = str(msg.get("from") or "").strip()
                if not msg_id or not sender:
                    continue

                if sender != authorized_admin_whatsapp_id.strip():
                    raise PermissionError("UNAUTHORIZED_WHATSAPP_SENDER")

                # Never accept unrestricted plain text messages as payment approvals
                if msg.get("type") != "interactive":
                    raise ValueError("PLAIN_TEXT_APPROVAL_NOT_ALLOWED")

                interactive = msg.get("interactive") or {}
                button_reply = interactive.get("button_reply") or {}
                button_id = str(button_reply.get("id") or "").strip()
                if ":" not in button_id:
                    raise ValueError("INVALID_BUTTON_PAYLOAD")

                action, raw_token = button_id.split(":", 1)
                if action not in PERMITTED_ACTIONS or len(raw_token) < 16:
                    raise ValueError("INVALID_ACTION_OR_TOKEN")

                return ParsedButtonAction(
                    action=action,
                    raw_token=raw_token,
                    message_id=msg_id,
                    sender_whatsapp_id=sender,
                )
    return None
