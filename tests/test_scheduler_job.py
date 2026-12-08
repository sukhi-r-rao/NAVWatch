"""Section 16.4: seed and daily job against a temporary database (no internet)."""

from datetime import date

import requests

from navwatch import api_client, config, db, seed
from navwatch.scheduler import run_daily_job
from tests.conftest import load_fixture

TODAY = date(2026, 12, 7)


def fixture_fetcher(code):
    payload = load_fixture("mfapi_118989.json")
    payload["meta"]["scheme_code"] = code
    return api_client.parse_response(payload, code)


def test_seed_keeps_window_plus_anchor(conn):
    r = seed.seed_fund(conn, 118989, today=TODAY, fetcher=fixture_fetcher)
    stored = db.get_navs(conn, 118989)
    # window_start = 07 Nov 2026; anchor = 06 Nov 2026; older 05 Nov and 02 Oct dropped
    assert stored[0][0] == date(2026, 11, 6)
    assert stored[-1][0] == date(2026, 12, 4)
    assert len(stored) == 12 and r.rows_added == 12
    assert r.summary() == "118989 HDFC Mid Cap: 12 rows added (06-11-2026 to 04-12-2026)"
    fund = db.get_fund(conn, 118989)
    assert fund["official_name"] == "HDFC Mid Cap Fund - Direct Plan - Growth Option"
    log = db.get_fetch_log(conn)
    assert log[0]["job"] == "seed" and log[0]["status"] == "ok" and log[0]["rows_added"] == 12


def test_seed_twice_is_safe(conn):
    seed.seed_fund(conn, 118989, today=TODAY, fetcher=fixture_fetcher)
    again = seed.seed_fund(conn, 118989, today=TODAY, fetcher=fixture_fetcher)
    assert again.rows_added == 0 and again.status == "no_new_data"
    assert db.count_navs(conn, 118989) == 12


def test_daily_job_twice_no_duplicates(conn):
    first = run_daily_job(conn, today=TODAY, fetcher=fixture_fetcher)
    assert all(r.rows_added > 0 for r in first)
    second = run_daily_job(conn, today=TODAY, fetcher=fixture_fetcher)
    assert all(r.rows_added == 0 and r.status == "no_new_data" for r in second)


def test_daily_job_fills_gap(conn):
    for code in config.SCHEME_CODES:
        db.ensure_fund_row(conn, code)
        recs = [r for r in fixture_fetcher(code).records if date(2026, 11, 20) <= r[0] <= date(2026, 12, 1)]
        db.insert_navs(conn, code, recs)
    results = run_daily_job(conn, today=TODAY, fetcher=fixture_fetcher)
    for r in results:
        assert r.rows_added == 3 and r.status == "ok"
    dates = [d for d, _ in db.get_navs(conn, 118989)][-3:]
    assert dates == [date(2026, 12, 2), date(2026, 12, 3), date(2026, 12, 4)]


def test_daily_job_ignores_future_dates(conn):
    run_daily_job(conn, today=date(2026, 12, 2), fetcher=fixture_fetcher)
    assert db.get_last_date(conn, 118989) == date(2026, 12, 2)


def test_bad_nav_skips_only_that_record(conn):
    def fetch(code):
        payload = load_fixture("mfapi_118989.json")
        payload["data"][1]["nav"] = "N.A."  # 03-12-2026
        return api_client.parse_response(payload, code)

    seed.seed_fund(conn, 118989, today=TODAY, fetcher=fetch)
    dates = [d for d, _ in db.get_navs(conn, 118989)]
    assert date(2026, 12, 3) not in dates and len(dates) == 11


def test_timeout_three_retries_then_error_and_continue(conn):
    calls = {}

    def fetch(code):
        def get(url, timeout):
            calls[code] = calls.get(code, 0) + 1
            if code == 151750:
                raise requests.Timeout("timed out")
            payload = load_fixture("mfapi_118989.json")
            return type("R", (), {"status_code": 200, "json": lambda self: payload})()

        return api_client.fetch_scheme(code, http_get=get, sleep=lambda s: None)

    results = run_daily_job(conn, today=TODAY, fetcher=fetch)
    assert calls[151750] == 4  # 1 try + 3 retries
    assert results[0].status == "error"
    assert all(r.status == "ok" for r in results[1:])  # continued with the next funds
    errors = [row for row in db.get_fetch_log(conn) if row["status"] == "error"]
    assert len(errors) == 1 and errors[0]["scheme_code"] == 151750
    status = db.get_last_run_status(conn)
    assert status["failed"] == 1 and status["status"] == "failed for 1 fund(s)"


def test_db_created_automatically(tmp_path):
    path = tmp_path / "sub" / "navwatch.db"
    c = db.connect(path)
    assert path.exists()
    tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"funds", "nav_history", "fetch_log"} <= tables
    c.close()


def test_snapshot_export_failure_never_breaks_the_update(monkeypatch):
    """A broken snapshot export is logged, not raised: the NAV update has already been saved."""
    import navwatch.export_snapshot as ex
    from navwatch.scheduler import export_snapshots

    def boom(*a, **k):
        raise OSError("disk full")

    monkeypatch.setattr(ex, "export", boom)
    export_snapshots()  # must not raise
