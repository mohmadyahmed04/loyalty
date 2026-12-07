from typing import Any
import httpx
from app.config import Settings, get_settings


class WhatsAppClient:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    @property
    def is_configured(self) -> bool:
        return bool(
            self.settings.whatsapp_access_token
            and self.settings.whatsapp_phone_number_id
            and self.settings.admin_whatsapp_id
        )

    async def send_message(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.is_configured:
            raise RuntimeError("WhatsApp Cloud API credentials are not configured")

        url = (
            f"https://graph.facebook.com/v22.0/"
            f"{self.settings.whatsapp_phone_number_id}/messages"
        )
        headers = {
            "Authorization": f"Bearer {self.settings.whatsapp_access_token}",
            "Content-Type": "application/json",
        }

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, json=payload, headers=headers)
            resp.raise_for_status()
            return resp.json()
