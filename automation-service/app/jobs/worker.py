from app.database import get_db_connection
from app.payments.service import dispatch_payment_approval_notification


async def process_pending_notification_jobs(limit: int = 20) -> dict[str, int]:
    processed = 0
    succeeded = 0
    failed = 0

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT payment_request_id::text
                FROM public.notification_jobs
                WHERE job_type = 'WHATSAPP_PAYMENT_APPROVAL'
                  AND status IN ('PENDING', 'FAILED')
                  AND attempts < max_attempts
                  AND next_retry_at <= now()
                ORDER BY created_at ASC
                LIMIT %s
                """,
                (limit,),
            )
            rows = cur.fetchall()

    for row in rows:
        processed += 1
        res = await dispatch_payment_approval_notification(row["payment_request_id"])
        if res.get("ok"):
            succeeded += 1
        else:
            failed += 1

    return {"processed": processed, "succeeded": succeeded, "failed": failed}
