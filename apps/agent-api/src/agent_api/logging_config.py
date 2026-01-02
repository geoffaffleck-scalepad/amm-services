import logging
import os


def configure_logging(level: str | int | None = None) -> None:
    """Configure a default logging setup if the app hasn't been configured yet.

    This is intentionally conservative:
    - If handlers are already configured (e.g. uvicorn, AWS Lambda runtime), do nothing.
    - Otherwise, configure a simple stdout/stderr logger suitable for local dev and scripts.
    """
    root_logger = logging.getLogger()
    if root_logger.handlers:
        return

    if level is None:
        level = os.environ.get("LOG_LEVEL", "INFO")

    if isinstance(level, str):
        normalized = level.strip().upper()
        resolved_level = getattr(logging, normalized, logging.INFO)
    else:
        resolved_level = int(level)

    logging.basicConfig(
        level=resolved_level,
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )
