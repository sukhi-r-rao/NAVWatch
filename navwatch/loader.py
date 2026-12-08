"""Step 1 – Load (v2 section 6): fetch one fund's raw NAV history from MFapi.in, with retries.

This step only fetches and validates the response shape. Cleaning (dates, NAV values,
duplicates, sorting, windowing) is Step 2 in cleaner.py.
"""

from __future__ import annotations

import time
from typing import Callable

import requests

from . import config

log = config.get_logger("navwatch.loader")


class LoadError(Exception):
    """The data could not be loaded (after retries, or the response is unusable)."""


def validate(payload: object) -> dict:
    """Return the payload if it is a usable MFapi response; raise LoadError (no retry) if not."""
    if not isinstance(payload, dict):
        raise LoadError("response is not a JSON object")
    if payload.get("status") != "SUCCESS":
        raise LoadError(f"status is {payload.get('status')!r}, not 'SUCCESS'")
    data = payload.get("data")
    if not isinstance(data, list) or not data:
        raise LoadError("data list is empty")
    return {"meta": payload.get("meta") or {}, "data": data}


def fetch_fund(
    scheme_code: int,
    http_get: Callable[..., requests.Response] | None = None,
    sleep: Callable[[float], None] = time.sleep,
    retry_delays: tuple[float, ...] = config.API_RETRY_DELAYS,
) -> dict:
    """GET {API_BASE_URL}/{scheme_code} → {"meta": ..., "data": [...]}.

    A timeout, connection error or non-200 status is retried 3 more times, waiting 5, 15 and 45
    seconds. Invalid JSON, a status other than "SUCCESS" or empty data raise LoadError at once.
    """
    get = http_get or requests.get
    url = f"{config.API_BASE_URL}/{scheme_code}"
    attempts = len(retry_delays) + 1
    last_error = ""
    for attempt in range(attempts):
        if attempt:
            delay = retry_delays[attempt - 1]
            log.info("fund %s: retry %d of %d in %ss", scheme_code, attempt, len(retry_delays), delay)
            sleep(delay)
        try:
            resp = get(url, timeout=config.API_TIMEOUT_SECONDS)
        except requests.RequestException as exc:  # timeout, connection error, ...
            last_error = f"{type(exc).__name__}: {exc}"
            log.warning("fund %s: request failed: %s", scheme_code, last_error)
            continue
        if resp.status_code != 200:
            last_error = f"HTTP status {resp.status_code}"
            log.warning("fund %s: %s", scheme_code, last_error)
            continue
        try:
            payload = resp.json()
        except ValueError as exc:
            raise LoadError(f"JSON could not be parsed: {exc}") from exc
        return validate(payload)
    raise LoadError(f"gave up after {attempts} attempts: {last_error}")


def main() -> None:  # pragma: no cover - manual check (Phase 1)
    """`python -m navwatch.loader 118989` prints the scheme name and the newest record."""
    import sys

    code = int(sys.argv[1]) if len(sys.argv) > 1 else config.FUNDS[0]["scheme_code"]
    raw = fetch_fund(code)
    print(raw["meta"].get("scheme_name"), "|", len(raw["data"]), "records | newest:", raw["data"][0])


if __name__ == "__main__":
    main()
