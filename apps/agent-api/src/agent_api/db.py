import contextlib
import logging
from typing import Iterator

import psycopg2
from psycopg2.extensions import connection as PsycopgConnection

from .config import ConfigError, load_db_config
from .logging_config import configure_logging

configure_logging()
logger = logging.getLogger(__name__)


@contextlib.contextmanager
def get_connection() -> Iterator[PsycopgConnection]:
    """Yield a new psycopg2 connection.

    For Lambda, creating a fresh connection per invocation is acceptable and
    keeps the implementation simple. Locally, this is also sufficient for
    development. We can introduce pooling later if needed.
    """
    try:
        cfg = load_db_config()
    except ConfigError:
        logger.exception("[db] Invalid database configuration")
        raise
    conn = psycopg2.connect(
        host=cfg.host,
        port=cfg.port,
        dbname=cfg.name,
        user=cfg.user,
        password=cfg.password,
    )
    try:
        yield conn
    finally:
        conn.close()
