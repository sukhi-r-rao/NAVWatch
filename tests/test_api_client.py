"""Section 5/15: parsing and retries using saved fixtures (no internet)."""

from datetime import date
from decimal import Decimal

import pytest
import requests

from navwatch import api_client
from tests.conftest import load_fixture


class FakeResponse:
    def __init__(self, status=200, payload=None, bad_json=False):
        self.status_code = status
        self._payload = payload
        self._bad = bad_json

    def json(self):
        if self._bad:
            raise ValueError("Expecting value")
        return self._payload


def test_parse_sorts_and_uses_decimal():
    data = api_client.parse_response(load_fixture("mfapi_118989.json"), 118989)
    dates = [d for d, _ in data.records]
    assert dates == sorted(dates)
    assert data.records[-1] == (date(2026, 12, 4), Decimal("103.0000"))
    assert data.scheme_name == "HDFC Mid Cap Fund - Direct Plan - Growth Option"
    assert all(isinstance(n, Decimal) for _, n in data.records)


def test_one_bad_nav_skips_only_that_record():
    payload = load_fixture("mfapi_118989.json")
    payload["data"][2]["nav"] = "N.A."  # 02-12-2026
    data = api_client.parse_response(payload, 118989)
    dates = [d for d, _ in data.records]
    assert date(2026, 12, 2) not in dates
    assert len(dates) == len(payload["data"]) - 1
    assert len(data.skipped) == 1


def test_bad_records_zero_bad_date_and_duplicate():
    data = api_client.parse_response(load_fixture("mfapi_bad_records.json"), 118989)
    by_date = dict(data.records)
    assert date(2026, 12, 5) not in by_date  # NAV 0 skipped
    assert by_date[date(2026, 12, 4)] == Decimal("103.0000")  # duplicate: first kept
    assert by_date[date(2026, 12, 2)] == Decimal("101.0000")
    assert len(data.skipped) == 4  # bad date, zero NAV, N.A., duplicate


@pytest.mark.parametrize("name", ["mfapi_status_error.json", "mfapi_empty.json"])
def test_failed_responses(name):
    with pytest.raises(api_client.ApiError):
        api_client.parse_response(load_fixture(name), 118989)


def test_fetch_success():
    payload = load_fixture("mfapi_118989.json")
    data = api_client.fetch_scheme(118989, http_get=lambda url, timeout: FakeResponse(200, payload), sleep=lambda s: None)
    assert len(data.records) == len(payload["data"])


def test_timeout_retries_three_times():
    calls, sleeps = [], []

    def get(url, timeout):
        calls.append((url, timeout))
        raise requests.Timeout("timed out")

    with pytest.raises(api_client.ApiError):
        api_client.fetch_scheme(118989, http_get=get, sleep=sleeps.append)
    assert len(calls) == 4  # first try + 3 retries
    assert sleeps == [5, 15, 45]
    assert calls[0] == ("https://api.mfapi.in/mf/118989", 15)


def test_http_error_then_success():
    payload = load_fixture("mfapi_118989.json")
    responses = iter([FakeResponse(503), FakeResponse(200, payload)])
    data = api_client.fetch_scheme(118989, http_get=lambda url, timeout: next(responses), sleep=lambda s: None)
    assert data.records


def test_bad_json_not_retried():
    calls = []

    def get(url, timeout):
        calls.append(url)
        return FakeResponse(200, bad_json=True)

    with pytest.raises(api_client.ApiError):
        api_client.fetch_scheme(118989, http_get=get, sleep=lambda s: None)
    assert len(calls) == 1


def test_health_check():
    ok = load_fixture("mfapi_latest_118989.json")
    assert api_client.health_check(lambda url, timeout: FakeResponse(200, ok)) is True

    def down(url, timeout):
        raise requests.ConnectionError("offline")

    assert api_client.health_check(down) is False
