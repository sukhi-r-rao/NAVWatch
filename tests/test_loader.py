"""Phase 1 – Load (v2 section 6): saved fixtures and mocked HTTP only (no internet)."""

import pytest
import requests

from navwatch import config, loader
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


@pytest.mark.parametrize("code", config.SCHEME_CODES)
def test_each_saved_fund_response_loads(code):
    payload = load_fixture(f"{code}.json")
    raw = loader.fetch_fund(code, http_get=lambda url, timeout: FakeResponse(200, payload), sleep=lambda s: None)
    assert raw["meta"]["scheme_name"] == config.FUNDS_BY_CODE[code]["official_name"]
    assert raw["data"] and {"date", "nav"} <= set(raw["data"][0])


def test_uses_the_right_url_and_15_second_timeout():
    seen = {}

    def get(url, timeout):
        seen.update(url=url, timeout=timeout)
        return FakeResponse(200, load_fixture("118989.json"))

    loader.fetch_fund(118989, http_get=get, sleep=lambda s: None)
    assert seen == {"url": "https://api.mfapi.in/mf/118989", "timeout": 15}


def test_timeout_retries_three_times_with_5_15_45_then_load_error():
    calls, sleeps = [], []

    def get(url, timeout):
        calls.append(url)
        raise requests.Timeout("read timed out")

    with pytest.raises(loader.LoadError, match="gave up after 4 attempts"):
        loader.fetch_fund(118989, http_get=get, sleep=sleeps.append)
    assert len(calls) == 4 and sleeps == [5, 15, 45]


def test_non_200_is_retried_then_succeeds():
    responses = iter([FakeResponse(503), FakeResponse(200, load_fixture("118989.json"))])
    raw = loader.fetch_fund(118989, http_get=lambda url, timeout: next(responses), sleep=lambda s: None)
    assert raw["data"]


@pytest.mark.parametrize("payload", [
    {"status": "ERROR", "data": [{"date": "04-12-2026", "nav": "1"}]},
    {"status": "SUCCESS", "data": []},
    ["not", "a", "dict"],
])
def test_unusable_response_raises_without_retry(payload):
    calls = []

    def get(url, timeout):
        calls.append(url)
        return FakeResponse(200, payload)

    with pytest.raises(loader.LoadError):
        loader.fetch_fund(118989, http_get=get, sleep=lambda s: None)
    assert len(calls) == 1


def test_invalid_json_raises_without_retry():
    calls = []

    def get(url, timeout):
        calls.append(url)
        return FakeResponse(200, bad_json=True)

    with pytest.raises(loader.LoadError, match="JSON"):
        loader.fetch_fund(118989, http_get=get, sleep=lambda s: None)
    assert len(calls) == 1
