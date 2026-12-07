from contextlib import contextmanager
from typing import Iterator, Optional
import psycopg
from psycopg.rows import dict_row
from app.config import get_settings


@contextmanager
def get_db_connection(database_url: Optional[str] = None) -> Iterator[psycopg.Connection]:
    dsn = database_url or get_settings().database_url
    if not dsn:
        raise RuntimeError("DATABASE_URL is not configured")
    with psycopg.connect(dsn, row_factory=dict_row) as conn:
        yield conn
