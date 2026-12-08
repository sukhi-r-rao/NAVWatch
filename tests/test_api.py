"""FastAPI layer and snapshot export (frontend spec sections 12 and 15.2 step 1). No internet."""

import json
from datetime import date

import pytest
from fastapi.testclient import TestClient

from navwatch import api_client, config, db, export_snapshot
from navwatch.seed import seed_fund
from tests.conftest import load_fixture

TODAY = date(2026, 12, 7)


def fetcher(code):
    return api_client.parse_response(load_fixture("mfapi_118989.json"), code)


@pytest.fixture
def seeded(tmp_path, monkeypatch):
    path = tmp_path / "navwatch.db"
    conn = db.connect(path)
    for code in config.SCHEME_CODES:
        seed_fund(conn, code, today=TODAY, fetcher=fetcher)
    conn.close()
    monkeypatch.setenv("NAVWATCH_DB_PATH", str(path))
    monkeypatch.setattr(db, "today_ist", lambda: TODAY)
    return path


@pytest.fixture
def client(seeded):
    from backend.api import app, limiter

    limiter.reset()
    return TestClient(app)


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_overview(client):
    data = client.get("/api/overview?threshold=1.0").json()
    assert [f["identity"]["scheme_code"] for f in data["funds"]] == config.SCHEME_CODES
    mid = data["funds"][2]
    assert mid["latest"]["nav_display"] == "₹103.0000"
    assert mid["latest"]["date_display"] == "04 Dec 2026"
    assert mid["changes"]["7"]["pct_display"] == "+3.00%"
    assert mid["changes"]["1"]["pct_display"] == "−0.19%"  # real minus sign in UI strings
    assert mid["days_over_threshold"] == 5  # 20 Nov vs the 06 Nov anchor (+1.52%) also counts
    assert data["threshold_display"] == "±1.0%"
    assert data["summary_sentence"].startswith("5 of 5 funds are higher than 30 days ago. 25 days crossed ±1.0%")
    assert len(data["recent_moves"]) == 8
    assert data["freshness"]["as_of"] == "2026-12-04" and data["freshness"]["stale"] is False


def test_fund_detail(client):
    data = client.get("/api/funds/118989?period=7&threshold=2").json()
    assert data["change"]["pct_display"] == "+3.00%" and data["change"]["date_range"] == "27 Nov – 04 Dec 2026"
    assert data["alerts"]["count"] == 3 and data["alerts"]["sentence"].startswith("3 of")
    assert data["alerts"]["days"][0]["date_display"] == "03 Dec 2026"
    assert data["risk"]["max_drawdown_display"] == "−2.53%"
    assert data["risk"]["drawdown_dates_display"] == "25 Nov → 27 Nov 2026"
    assert data["ledger"][0]["date"] == "2026-12-04"
    assert set(data["changes"]) == {"1", "7", "14", "30"}


def test_fund_not_found(client):
    r = client.get("/api/funds/999999")
    assert r.status_code == 404
    assert r.json() == {"error": {"code": "fund_not_found",
                                  "message": "NAVWatch tracks 5 funds, and 999999 isn't one of them."}}


def test_bad_period(client):
    r = client.get("/api/funds/118989?period=60")
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_period"


def test_csv(client):
    r = client.get("/api/funds/118989/csv")
    assert r.status_code == 200 and r.text.startswith("nav_date,nav,daily_change_pct")
    assert 'filename="navwatch_118989.csv"' in r.headers["content-disposition"]


def test_compare(client):
    data = client.get("/api/compare").json()
    assert [r["identity"]["scheme_code"] for r in data["table"]] == config.SCHEME_CODES
    assert data["funds"][0]["points"][0]["indexed_display"] == "100.00"
    assert data["caption"].startswith("Each fund rescaled to 100 on ")
    assert data["disclaimer"] == config.DISCLAIMER


def test_ask_answer(client):
    r = client.post("/api/ask", json={"question": "How has this fund's NAV changed this week?", "selected_scheme_code": 118989})
    data = r.json()
    assert data["kind"] == "answer" and data["parser"] == "rule"
    assert data["blocks"][0]["sentence"].startswith("HDFC Mid Cap: NAV went up by +3.00% (+₹3.0000).")
    assert data["blocks"][0]["date_range"] == "27 Nov 2026 – 04 Dec 2026"
    assert data["calculation"][0]["formula_latex"].startswith(r"\frac{103.0000 - 100.0000}")
    assert data["disclaimer"] == config.DISCLAIMER


def test_ask_refusal(client):
    data = client.post("/api/ask", json={"question": "Will defence go up next week?", "selected_scheme_code": 118989}).json()
    assert data["kind"] == "refusal" and data["blocks"][0]["sentence"].startswith("I can't predict future NAVs.")
    assert data["suggested_question"]


def test_ask_rate_limit(client):
    for _ in range(20):
        assert client.post("/api/ask", json={"question": "Show alerts"}).status_code == 200
    r = client.post("/api/ask", json={"question": "Show alerts"})
    assert r.status_code == 429
    assert r.json()["error"]["message"] == "Too many questions at once. Wait a minute and try again."


def test_status(client):
    data = client.get("/api/status").json()
    assert data["runs"][0]["run_type"] == "Initial load" or len(data["runs"]) >= 1
    assert data["runs"][-1]["funds"][0]["status_display"].startswith("Added ")
    assert data["ai_mode_display"] == "Question understanding: rule-based"


def test_no_database(tmp_path, monkeypatch):
    from backend.api import app

    monkeypatch.setenv("NAVWATCH_DB_PATH", str(tmp_path / "missing.db"))
    r = TestClient(app).get("/api/overview")
    assert r.status_code == 503 and r.json()["error"]["code"] == "no_data"


def test_api_never_writes(client, seeded):
    before = seeded.stat().st_mtime_ns
    client.get("/api/overview"); client.post("/api/ask", json={"question": "Show alerts"})
    assert seeded.stat().st_mtime_ns == before


def test_export_snapshot(seeded, tmp_path):
    out = export_snapshot.export(tmp_path / "snapshot.json", conn=db.connect(seeded))
    data = json.loads(out.read_text(encoding="utf-8"))
    assert out.stat().st_size < 250 * 1024
    assert data["as_of"] == "2026-12-04"
    mid = data["funds"][2]
    assert len(mid["threshold_lookup"]) == 50
    assert mid["threshold_lookup"]["1.0"]["count"] == 5
    assert mid["threshold_lookup"]["2.0"]["dates"] == ["2026-11-25", "2026-11-27", "2026-12-03"]
    assert [e["question"] for e in data["examples"]] == [
        "How has HDFC Mid Cap changed this week?", "Which days crossed 2% for HDFC Small Cap?", "How volatile is HDFC Defence?"]
    assert all(e["kind"] == "answer" for e in data["examples"])
    assert all(r["kind"] == "refusal" for r in data["refusals"])


def test_export_app_snapshot_matches_api(seeded, tmp_path, client):
    """The app fallback file holds exactly what the API returns at the default threshold."""
    export_snapshot.export(tmp_path / "snapshot.json", conn=db.connect(seeded))
    app = json.loads((tmp_path / "app-snapshot.json").read_text(encoding="utf-8"))
    assert (tmp_path / "app-snapshot.json").stat().st_size < 400 * 1024
    # Identical apart from the freshness line, which in a snapshot avoids "tonight"/"tomorrow".
    def same(a, b):
        a, b = json.loads(json.dumps(a)), json.loads(json.dumps(b))
        assert "Updates run at" in a["freshness"].pop("line")
        b["freshness"].pop("line")
        assert a == b
    same(app["overview"], client.get("/api/overview").json())
    same(app["funds"]["118989"], client.get("/api/funds/118989").json())
    assert set(app["funds"]) == {str(c) for c in config.SCHEME_CODES}
    assert app["compare"]["table"][0]["identity"]["scheme_code"] == 151750
    assert app["status"]["runs"]


def test_live_snapshot_endpoint_matches_export(seeded, tmp_path, client):
    """/api/snapshot returns the same landing data as the exported file (apart from generated_at)."""
    export_snapshot.export(tmp_path / "snapshot.json", conn=db.connect(seeded))
    exported = json.loads((tmp_path / "snapshot.json").read_text(encoding="utf-8"))
    live = client.get("/api/snapshot").json()
    exported.pop("generated_at"), live.pop("generated_at")
    assert live == exported


def test_next_update_phrase_follows_the_schedule():
    from datetime import datetime
    from navwatch import views
    from navwatch.db import IST
    at = lambda h, m: datetime(2026, 12, 7, h, m, tzinfo=IST)
    assert views.next_update_phrase(at(8, 59)) == "this morning at 09:00 IST"
    assert views.next_update_phrase(at(9, 0)) == "tonight at 23:30 IST"
    assert views.next_update_phrase(at(23, 29)) == "tonight at 23:30 IST"
    assert views.next_update_phrase(at(23, 30)) == "tomorrow at 09:00 IST"


def test_snapshot_freshness_line_does_not_go_out_of_date(client):
    line = client.get("/api/snapshot").json()["freshness"]["line"]
    assert "tonight" not in line and "tomorrow" not in line and "Updates run at 23:30 and 09:00 IST" in line
