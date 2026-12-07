from datetime import datetime, timedelta, timezone


def compute_backoff_next_retry(attempts: int, base_seconds: int = 30) -> datetime:
    delay = min(base_seconds * (2 ** max(attempts - 1, 0)), 3600)
    return datetime.now(timezone.utc) + timedelta(seconds=delay)
