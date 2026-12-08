from typing import Any
import httpx
from app.config import Settings, get_settings


class ResendClient:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    @property
    def is_configured(self) -> bool:
        return bool(
            self.settings.email_provider.lower() == "resend"
            and self.settings.resend_api_key.strip()
            and self.settings.admin_email.strip()
            and self.settings.email_from.strip()
        )

    async def send_email(
        self,
        *,
        to: list[str],
        subject: str,
        html: str,
    ) -> dict[str, Any]:
        if not self.is_configured:
            raise RuntimeError("Resend email credentials are not configured")

        headers = {
            "Authorization": f"Bearer {self.settings.resend_api_key.strip()}",
            "Content-Type": "application/json",
        }
        payload = {
            "from": self.settings.email_from.strip(),
            "to": to,
            "subject": subject,
            "html": html,
        }

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://api.resend.com/emails",
                json=payload,
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()
