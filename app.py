"""Entrypoint exposing src.api:app for `uvicorn app:app` and `uvicorn src.api:app`."""

from src.api import app  # noqa: F401
