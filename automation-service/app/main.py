from fastapi import FastAPI
from app.config import get_settings
from app.payments.routes import router as internal_payments_router
from app.whatsapp.webhook import router as whatsapp_router

settings = get_settings()

app = FastAPI(
    title="RECALL SaaS Automation Service",
    version="1.0.0",
    docs_url=None if settings.app_env == "production" else "/docs",
)

app.include_router(internal_payments_router)
app.include_router(whatsapp_router)


@app.get("/health")
def health():
    return {
        "ok": True,
        "service": "recall-automation",
        "whatsappConfigured": bool(
            settings.whatsapp_access_token
            and settings.whatsapp_phone_number_id
            and settings.admin_whatsapp_id
        ),
        "env": settings.app_env,
    }
