from app.database import get_db_connection


def run_subscription_lifecycle() -> dict:
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT public.process_subscription_lifecycle() AS result")
            row = cur.fetchone()
        conn.commit()
        return row["result"] if row else {}
