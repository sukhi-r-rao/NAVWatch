"""MFapi.in client: fetch NAV history with retries and parse it exactly (section 5)."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Callable

import requests

from . import config

log = config.get_logger("navwatch.api")

Record = tuple[date, Decimal]


class ApiError(Exception):
    """The API call failed (after retries, or with a response that cannot be used)."""


@dataclass
class SchemeData:
    """Parsed response of GET /mf/{scheme_code}."""

    scheme_code: int
    scheme_name: str
    fund_house: str | None
    records: list[Record]  # sorted by date, ascending, no duplicates
    skipped: list[str] = field(default_factory=list)


def parse_response(payload: object, scheme_code: int) -> SchemeData:
    """Validate and parse an MFapi JSON payload; bad records are skipped and logged."""
    if not isinstance(payload, dict):
        raise ApiError("response is not a JSON object")
    if payload.get("status") != "SUCCESS":
        raise ApiError(f"status is {payload.get('status')!r}, not 'SUCCESS'")
    data = payload.get("data")
    if not isinstance(data, list) or not data:
        raise ApiError("data list is empty")
    meta = payload.get("meta") or {}

    skipped: list[str] = []
    seen: dict[date, Decimal] = {}
    for raw in data:
        try:
            d = datetime.strptime(str(raw.get("date", "")).strip(), "%d-%m-%Y").date()
        except (ValueError, AttributeError):
            msg = f"fund {scheme_code}: skipped record with bad date {raw!r}"
            log.warning(msg)
            skipped.append(msg)
            continue
        nav_text = str(raw.get("nav", "")).strip()
        try:
            nav = Decimal(nav_text)
            if not nav.is_finite() or nav <= 0:
                raise InvalidOperation
        except (InvalidOperation, ValueError):
            msg = f"fund {scheme_code}: skipped record on {d.isoformat()} with bad NAV {nav_text!r}"
            log.warning(msg)
            skipped.append(msg)
            continue
        if d in seen:
            msg = f"fund {scheme_code}: duplicate date {d.isoformat()}, kept the first record"
            log.warning(msg)
            skipped.append(msg)
            continue
        seen[d] = nav

    if not seen:
        raise ApiError("no valid NAV records in response")
    return SchemeData(
        scheme_code=scheme_code,
        scheme_name=str(meta.get("scheme_name") or config.FUNDS_BY_CODE.get(scheme_code, {}).get("short_name", scheme_code)),
        fund_house=meta.get("fund_house"),
        records=sorted(seen.items()),
        skipped=skipped,
    )


def fetch_scheme(
    scheme_code: int,
    http_get: Callable[..., requests.Response] | None = None,
    sleep: Callable[[float], None] = time.sleep,
    retry_delays: tuple[float, ...] = config.API_RETRY_DELAYS,
) -> SchemeData:
    """Fetch the full NAV history of one fund, retrying network/HTTP failures 3 times."""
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
        # From here on, failures are not retried (bad JSON, bad status, empty data).
        try:
            payload = resp.json()
        except ValueError as exc:
            raise ApiError(f"JSON could not be parsed: {exc}") from exc
        return parse_response(payload, scheme_code)
    raise ApiError(f"gave up after {attempts} attempts: {last_error}")


def health_check(http_get: Callable[..., requests.Response] | None = None) -> bool:
    """Call /latest for the first fund once; True if the data source is reachable."""
    get = http_get or requests.get
    code = config.FUNDS[0]["scheme_code"]
    try:
        resp = get(f"{config.API_BASE_URL}/{code}/latest", timeout=config.API_TIMEOUT_SECONDS)
        ok = resp.status_code == 200 and resp.json().get("status") == "SUCCESS"
    except (requests.RequestException, ValueError) as exc:
        log.warning("health check failed: %s", exc)
        return False
    if not ok:
        log.warning("health check failed: unexpected response")
    return ok
