"""Phase 8 – Scheduler (v2 section 14), against temporary Chroma folders (no internet)."""

from datetime import date, datetime

import pytest
import requests

from navwatch import cleaner, config, loader, seed
from navwatch.scheduler import run_daily_job
from navwatch.vectordb import NAV_RECORDS, VectorStore
from tests.conftest import dataset_rows, fixture_fetcher

TODAY = date(2026, 12, 7)


def section17_fetcher(code):
    return {"meta": {"scheme_code": code}, "data": dataset_rows()}


@pytest.fixture
def store(tmp_path):
    s = VectorStore(tmp_path / "chroma")
    seed.seed_reference(s)
    return s


def test_running_the_job_twice_adds_rows_once(store):
    first = run_daily_job(store, today=TODAY, fetcher=fixture_fetcher)      # empty store: seeds each fund
    assert all(r.status == "ok" and r.rows_added > 0 for r in first)
    second = run_daily_job(store, today=TODAY, fetcher=fixture_fetcher)
    assert all(r.status == "no_new_data" and r.rows_added == 0 for r in second)
    assert len(store.get_daily_records(118989)) == first[2].rows_added


def test_data_up_to_01_dec_plus_fixture_up_to_04_dec_adds_02_03_04_dec(store):
    run_at = datetime(2026, 12, 1, 23, 30, tzinfo=config.IST)
    for code in config.SCHEME_CODES:
        seed.store_records(store, code, cleaner.clean(dataset_rows(), code, date(2026, 12, 1)), run_at)
        assert store.latest_date(code) == date(2026, 12, 1)
    results = run_daily_job(store, today=date(2026, 12, 4), fetcher=section17_fetcher)
    assert [(r.status, r.rows_added) for r in results] == [("ok", 3)] * 5
    recs = store.get_daily_records(118989, 20261202, 20261204)
    assert [r["date_iso"] for r in recs] == ["2026-12-02", "2026-12-03", "2026-12-04"]
    assert recs[0]["prev_date_iso"] == "2026-12-01"                 # first new day compares with 01 Dec
    week = store.collection(NAV_RECORDS).get(ids=["118989_W202649"])["metadatas"][0]
    assert week["trading_days"] == 5 and week["end_nav"] == "103.0000"   # the week was rebuilt


def test_future_dates_are_ignored(store):
    run_at = datetime(2026, 12, 1, 23, 30, tzinfo=config.IST)
    seed.store_records(store, 118989, cleaner.clean(dataset_rows(), 118989, date(2026, 12, 1)), run_at)
    run_daily_job(store, today=date(2026, 12, 2), fetcher=section17_fetcher)
    assert store.latest_date(118989) == date(2026, 12, 2)


def test_weekend_run_logs_no_new_data(store):
    run_daily_job(store, today=date(2026, 12, 4), fetcher=section17_fetcher,
                  run_at=datetime(2026, 12, 4, 23, 30, tzinfo=config.IST))
    results = run_daily_job(store, today=date(2026, 12, 6), fetcher=section17_fetcher,      # a Sunday
                            run_at=datetime(2026, 12, 6, 23, 30, tzinfo=config.IST))
    assert all(r.status == "no_new_data" for r in results)
    assert {m["status"] for m in store.recent_runs(1)[0]} == {"no_new_data"}


def test_timeout_is_logged_as_error_and_other_funds_still_update(store):
    calls = {}

    def fetch(code):
        def get(url, timeout):
            calls[code] = calls.get(code, 0) + 1
            if code == 151750:
                raise requests.Timeout("read timed out")
            return type("R", (), {"status_code": 200, "json": lambda self: fixture_fetcher(code)})()

        return loader.fetch_fund(code, http_get=get, sleep=lambda s: None)

    results = run_daily_job(store, today=TODAY, fetcher=fetch)
    assert calls[151750] == 4                                         # 1 try + 3 retries
    assert results[0].status == "error"
    assert all(r.status == "ok" for r in results[1:])                 # continued with the next funds
    run = store.recent_runs(1)[0]
    errors = [m for m in run if m["status"] == "error"]
    assert len(errors) == 1 and errors[0]["scheme_code"] == 151750 and "Timeout" in errors[0]["message"]


def test_bad_nav_skips_only_that_record(store):
    def fetch(code):
        rows = dataset_rows()
        rows[1]["nav"] = "N.A."  # 03 Dec 2026
        return {"meta": {}, "data": rows}

    seed.seed_fund(store, 118989, today=date(2026, 12, 4), fetcher=fetch)
    dates = [r["date"] for r in store.get_daily_records(118989)]
    assert date(2026, 12, 3) not in dates and len(dates) == 10


def test_run_log_lives_in_chroma_with_the_spec_fields(store):
    run_daily_job(store, today=TODAY, fetcher=fixture_fetcher)
    entry = store.recent_runs(1)[0][0]
    assert set(entry) >= {"run_at", "job", "scheme_code", "status", "rows_added", "message"}
    ids = store.collection("run_log").get(include=[])["ids"]
    assert all(i.startswith("run_") for i in ids)


def test_snapshot_export_failure_never_breaks_the_update(monkeypatch):
    """A broken snapshot export is logged, not raised: the NAV update has already been saved."""
    import navwatch.export_snapshot as ex
    from navwatch.scheduler import export_snapshots

    def boom(*a, **k):
        raise OSError("disk full")

    monkeypatch.setattr(ex, "export", boom)
    export_snapshots()  # must not raise
