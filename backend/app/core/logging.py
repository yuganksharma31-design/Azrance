import json
import logging
import sys
from typing import Any


def configure_logging(level: int = logging.INFO) -> logging.Logger:
    logger = logging.getLogger("azrance")
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        formatter = logging.Formatter(
            "%(asctime)s | %(levelname)s | %(name)s | %(message)s"
        )
        handler.setFormatter(formatter)
        logger.addHandler(handler)
    logger.setLevel(level)
    return logger


logger = configure_logging()


def log_event(event: str, level: int = logging.INFO, **fields: Any) -> None:
    """Emit structured JSON log line for observability in production."""
    payload = {"event": event, **fields}
    logger.log(level, json.dumps(payload, default=str))
