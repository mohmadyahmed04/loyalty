from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel
from app.config import get_settings
from app.payments.service import dispatch_payment_approval_notification
from app.security import verify_internal_signature

router = APIRouter(prefix="/internal/events", tags=["internal"])


class PaymentSubmittedEvent(BaseModel):
    paymentRequestId: str
    notificationJobId: str | None = None


@router.post("/payment-submitted")
async def handle_payment_submitted(
    request: Request,
    x_recall_timestamp: str | None = Header(default=None),
    x_recall_signature: str | None = Header(default=None),
):
    raw_body = await request.body()
    settings = get_settings()

    if not verify_internal_signature(
        settings.internal_service_secret,
        x_recall_timestamp,
        raw_body,
        x_recall_signature,
    ):
        raise HTTPException(status_code=401, detail="Invalid internal service signature")

    event = PaymentSubmittedEvent.model_validate_json(raw_body)
    return await dispatch_payment_approval_notification(
        event.paymentRequestId,
        settings=settings,
    )


@router.post("/lifecycle")
async def handle_lifecycle_event(
    request: Request,
    x_recall_timestamp: str | None = Header(default=None),
    x_recall_signature: str | None = Header(default=None),
):
    raw_body = await request.body()
    settings = get_settings()
    if not verify_internal_signature(
        settings.internal_service_secret,
        x_recall_timestamp,
        raw_body,
        x_recall_signature,
    ):
        raise HTTPException(status_code=401, detail="Invalid internal service signature")
    return {"ok": True, "received": True}
