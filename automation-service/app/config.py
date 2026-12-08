from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    database_url: str = ""
    internal_service_secret: str = "dev-only-internal-service-secret-min-16"

    # Email Payment Approval (Resend)
    email_provider: str = "resend"
    resend_api_key: str = ""
    admin_email: str = "mohmadyahmed04@gmail.com"
    email_from: str = "onboarding@resend.dev"

    # WhatsApp (Preserved for future activation; disabled in current MVP)
    whatsapp_enabled: bool = False
    whatsapp_access_token: str = ""
    whatsapp_phone_number_id: str = ""
    whatsapp_business_account_id: str = ""
    whatsapp_app_secret: str = ""
    whatsapp_verify_token: str = ""
    whatsapp_payment_template_name: str = "recall_payment_approval"
    admin_whatsapp_id: str = ""

    app_base_url: str = "http://localhost:3000"
    approval_token_ttl_hours: int = 24


@lru_cache
def get_settings() -> Settings:
    return Settings()
