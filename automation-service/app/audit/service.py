from typing import Any, Optional
import psycopg


def write_audit_log(
    conn: psycopg.Connection,
    *,
    action: str,
    target_type: str,
    target_id: Optional[str] = None,
    organization_id: Optional[str] = None,
    actor_role: str = "SYSTEM",
    metadata: Optional[dict[str, Any]] = None,
) -> None:
    import json

    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO public.audit_logs (
              organization_id, actor_role, action, target_type, target_id, metadata
            )
            VALUES (%s, %s, %s, %s, %s, %s::jsonb)
            """,
            (
                organization_id,
                actor_role,
                action,
                target_type,
                target_id,
                json.dumps(metadata or {}),
            ),
        )
