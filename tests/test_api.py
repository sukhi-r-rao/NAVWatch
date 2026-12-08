"""Phase 9 – API (v2 section 15.1) with FastAPI's TestClient, against the section 17 test store. No internet."""

import json
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient

from navwatch import config, export_snapshot, views


@pytest.fixture
def store(section17_store, monkeypatch):
    monkeypatch.setenv("NAVWATCH_CHROMA_PATH", str(section17_store.path))
    monkeypatch.setattr(config, "today_ist", lambda: date(2026, 12, 7))
    return section17_store


@pytest.fixture
def client(store):
    from backend.api import app, limiter

    limiter.reset()
    return TestClient(app)


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_the_root_address_opens_the_website(client, monkeypatch):
    from backend import api

    monkeypatch.setattr(api, "WEBSITE_URL", "https://example.test")
    r = client.get("/", follow_redirects=False)
    assert r.status_code == 307 and r.headers["location"] == "https://example.test"
    monkeypatch.setattr(api, "WEBSITE_URL", None)
    assert client.get("/", follow_redirects=False).status_code == 404


def test_overview(client):
    r = client.get("/api/overview?threshold=1.0")
    assert r.status_code == 200
    data = r.json()
    assert [f["identity"]["scheme_code"] for f in data["funds"]] == config.SCHEME_CODES
    mid = data["funds"][2]
    assert mid["identity"]["official_name"] == "HDFC Mid Cap Fund - Direct Plan - Growth Option"
    assert mid["latest"]["nav_display"] == "₹103.0000" and mid["latest"]["date_display"] == "04 Dec 2026"
    assert mid["changes"]["7"]["pct_display"] == "+3.00%"
    assert mid["changes"]["1"]["pct_display"] == "−0.19%"  # real minus sign in UI strings
    assert mid["days_over_threshold"] == 4                   # section 17: 4 of 10 days at ±1.0%
    assert len(mid["sparkline"]) == 11
    assert data["summary_sentence"] == "5 of 5 funds are higher than 30 days ago. 20 days crossed ±1.0% across all funds in the last 30 days."
    assert len(data["recent_moves"]) == 8
    assert data["freshness"]["as_of"] == "2026-12-04" and data["freshness"]["stale"] is False
    assert data["freshness"]["saved_display"] == "04 Dec 2026, 23:30 IST"   # from the chunks' metadata


def test_fund_detail(client):
    data = client.get("/api/funds/118989?period=7&threshold=2").json()
    assert data["change"]["pct_display"] == "+3.00%" and data["change"]["date_range"] == "27 Nov – 04 Dec 2026"
    assert data["alerts"]["count"] == 3 and data["alerts"]["sentence"].startswith("3 of 10")
    assert data["alerts"]["days"][0]["date_display"] == "03 Dec 2026"
    assert data["risk"]["volatility_display"] == "1.38%" and data["risk"]["max_drawdown_display"] == "−2.53%"
    assert data["risk"]["drawdown_dates_display"] == "25 Nov → 27 Nov 2026"
    assert data["ledger"][0]["date"] == "2026-12-04" and set(data["changes"]) == {"1", "7", "14", "30"}
    assert any(d["crossed"] for d in data["series"])


def test_fund_not_found_has_the_exact_message(client):
    r = client.get("/api/funds/999999")
    assert r.status_code == 404
    assert r.json() == {"error": {"code": "fund_not_found", "message": "NAVWatch tracks 5 funds, and 999999 isn't one of them."}}


def test_bad_period(client):
    r = client.get("/api/funds/118989?period=60")
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_period"


def test_csv_has_the_spec_columns(client):
    r = client.get("/api/funds/118989/csv")
    assert r.status_code == 200
    lines = r.text.splitlines()
    assert lines[0] == "nav_date,nav,daily_change_pct" and lines[1] == "2026-11-20,100.0000,"
    assert lines[-1].startswith("2026-12-04,103.0000,-0.19")
    assert 'filename="navwatch_118989.csv"' in r.headers["content-disposition"]


def test_compare(client):
    data = client.get("/api/compare").json()
    assert [r["identity"]["scheme_code"] for r in data["table"]] == config.SCHEME_CODES
    assert data["funds"][0]["points"][0]["indexed_display"] == "100.00"
    assert data["funds"][0]["points"][-1]["indexed_display"] == "103.00"
    assert data["caption"] == "Each fund rescaled to 100 on 20 Nov 2026. Date range: 20 Nov – 04 Dec 2026."
    assert data["disclaimer"] == config.DISCLAIMER


def test_ask_answer_returns_the_reply_object(client):
    data = client.post("/api/ask", json={"question": "How has this fund's NAV changed this week?",
                                         "selected_scheme_code": 118989, "threshold": 1.0}).json()
    assert data["kind"] == "answer" and data["question_type"] == "change" and data["refusal_type"] is None
    assert data["parser"] == "embedding" and data["scheme_codes"] == [118989]
    assert data["blocks"][0]["sentence"].startswith("HDFC Mid Cap: NAV went up by +3.00% (+₹3.0000).")
    assert data["blocks"][0]["date_range"] == "27 Nov 2026 – 04 Dec 2026"
    assert data["calculation"][0]["formula"] == "(103.0000 − 100.0000) ÷ 100.0000 × 100 = 3.0000%"
    assert data["calculation"][0]["formula_latex"].startswith(r"\frac{103.0000 - 100.0000}")
    assert data["disclaimer"] == config.DISCLAIMER


def test_ask_latest_nav_and_knowledge(client):
    latest = client.post("/api/ask", json={"question": "What is the latest NAV of the short term fund?", "selected_scheme_code": 118989}).json()
    assert latest["question_type"] == "latest_nav" and latest["scheme_codes"] == [119016]
    know = client.post("/api/ask", json={"question": "What is NAV?", "selected_scheme_code": 118989}).json()
    assert know["question_type"] == "knowledge" and know["calculation"] == []
    assert know["blocks"][0]["source"] == "glossary.md" and "Source:" not in know["blocks"][0]["sentence"]
    assert know["blocks"][0]["sentence"].startswith("NAV (Net Asset Value) is the price of one unit")
    assert latest["blocks"][0]["source"] is None


def test_ask_prediction_is_refused(client):
    data = client.post("/api/ask", json={"question": "Will defence go up next week?", "selected_scheme_code": 118989}).json()
    assert data["kind"] == "refusal" and data["question_type"] is None and data["refusal_type"] == "prediction"
    assert data["blocks"][0]["sentence"].startswith("I can't predict future NAVs.")
    assert data["suggested_question"]


def test_ask_rate_limit_20_per_minute(client):
    for _ in range(20):
        assert client.post("/api/ask", json={"question": "Show alerts"}).status_code == 200
    r = client.post("/api/ask", json={"question": "Show alerts"})
    assert r.status_code == 429
    assert r.json()["error"]["message"] == "Too many questions at once. Wait a minute and try again."


def test_status_reads_the_run_log(client):
    data = client.get("/api/status").json()
    assert data["runs"] and data["runs"][0]["run_type"] == "Initial load"
    assert data["runs"][0]["funds"][0]["status_display"] == "Added 11 entries"
    assert data["next_runs"] == "Next runs: 23:30 and 09:00 IST"
    assert data["data_source"] == "Data source: AMFI via MFapi.in"
    assert "embedding" in data["ai_mode_display"]


def test_no_vector_database_gives_503(tmp_path, monkeypatch):
    from backend.api import app

    monkeypatch.setenv("NAVWATCH_CHROMA_PATH", str(tmp_path / "missing"))
    r = TestClient(app).get("/api/overview")
    assert r.status_code == 503 and r.json()["error"]["code"] == "no_data"


def test_api_never_writes_nav_records(client, store):
    from navwatch.vectordb import NAV_RECORDS, RUN_LOG

    before = (store.count(NAV_RECORDS), store.count(RUN_LOG))
    client.get("/api/overview")
    client.post("/api/ask", json={"question": "Show alerts"})
    assert (store.count(NAV_RECORDS), store.count(RUN_LOG)) == before


def test_export_snapshot(store, tmp_path):
    out = export_snapshot.export(tmp_path / "snapshot.json", store=store)
    data = json.loads(out.read_text(encoding="utf-8"))
    assert out.stat().st_size < 250 * 1024
    assert data["as_of"] == "2026-12-04"
    mid = data["funds"][2]
    assert len(mid["threshold_lookup"]) == 50
    assert mid["threshold_lookup"]["1.0"]["count"] == 4
    assert mid["threshold_lookup"]["2.0"]["dates"] == ["2026-11-25", "2026-11-27", "2026-12-03"]
    assert [e["question"] for e in data["examples"]] == [
        "How has HDFC Mid Cap changed this week?", "Which days crossed 2% for HDFC Small Cap?", "How volatile is HDFC Defence?"]
    assert [e["question_type"] for e in data["examples"]] == ["change", "threshold", "risk"]
    assert [r["refusal_type"] for r in data["refusals"]] == ["prediction", "advice", "off_topic"]


def test_export_app_snapshot_matches_api(store, tmp_path, client):
    """The app fallback file holds exactly what the API returns at the default threshold."""
    export_snapshot.export(tmp_path / "snapshot.json", store=store)
    app = json.loads((tmp_path / "app-snapshot.json").read_text(encoding="utf-8"))
    assert (tmp_path / "app-snapshot.json").stat().st_size < 400 * 1024

    def same(a, b):  # identical apart from the freshness line, which in a snapshot avoids "tonight"/"tomorrow"
        a, b = json.loads(json.dumps(a)), json.loads(json.dumps(b))
        assert "Updates run at" in a["freshness"].pop("line")
        b["freshness"].pop("line")
        assert a == b

    same(app["overview"], client.get("/api/overview").json())
    same(app["funds"]["118989"], client.get("/api/funds/118989").json())
    assert set(app["funds"]) == {str(c) for c in config.SCHEME_CODES}


def test_live_snapshot_endpoint_matches_export(store, tmp_path, client):
    """/api/snapshot returns the same landing data as the exported file (apart from generated_at)."""
    export_snapshot.export(tmp_path / "snapshot.json", store=store)
    exported = json.loads((tmp_path / "snapshot.json").read_text(encoding="utf-8"))
    live = client.get("/api/snapshot").json()
    exported.pop("generated_at"), live.pop("generated_at")
    assert live == exported


def test_next_update_phrase_follows_the_schedule():
    at = lambda h, m: datetime(2026, 12, 7, h, m, tzinfo=config.IST)
    assert views.next_update_phrase(at(8, 59)) == "this morning at 09:00 IST"
    assert views.next_update_phrase(at(9, 0)) == "tonight at 23:30 IST"
    assert views.next_update_phrase(at(23, 29)) == "tonight at 23:30 IST"
    assert views.next_update_phrase(at(23, 30)) == "tomorrow at 09:00 IST"


def test_snapshot_freshness_line_does_not_go_out_of_date(client):
    line = client.get("/api/snapshot").json()["freshness"]["line"]
    assert "tonight" not in line and "tomorrow" not in line and "Updates run at 23:30 and 09:00 IST" in line
