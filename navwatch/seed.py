"""Initial 30-day load (section 7). Run once with `python -m navwatch.seed`; safe to re-run."""

from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Callable

from . import config, db
from .api_client import ApiError, SchemeData, fetch_scheme

log = config.get_logger("navwatch.seed")


@dataclass
class FundRunResult:
    """Outcome of loading one fund (used by both the seed and the daily job)."""

    scheme_code: int
    status: str  # 'ok', 'no_new_data' or 'error'
    rows_added: int = 0
    first_date: date | None = None
    last_date: date | None = None
    message: str | None = None

    def summary(self) -> str:
        """One-line human summary, e.g. '118989 HDFC Mid Cap: 22 rows added (06-11-2026 to 04-12-2026)'."""
        name = config.FUNDS_BY_CODE[self.scheme_code]["short_name"]
        if self.status == "error":
            return f"{self.scheme_code} {name}: error – {self.message}"
        span = ""
        if self.first_date and self.last_date:
            span = f" ({self.first_date:%d-%m-%Y} to {self.last_date:%d-%m-%Y})"
        return f"{self.scheme_code} {name}: {self.rows_added} rows added{span}"


def select_seed_records(records, today: date, days: int = config.HISTORY_DAYS):
    """Keep records from today-`days` to today (inclusive) plus the one anchor record before the window."""
    window_start = today - timedelta(days=days)
    in_window = [(d, n) for d, n in records if window_start <= d <= today]
    before = [(d, n) for d, n in records if d < window_start]
    anchor = [max(before)] if before else []
    return anchor + in_window


def seed_fund(conn: sqlite3.Connection, scheme_code: int, today: date | None = None,
              fetcher: Callable[[int], SchemeData] = fetch_scheme, run_at: datetime | None = None) -> FundRunResult:
    """Load the last 30 days (+ anchor) of one fund; logs to fetch_log with job='seed'."""
    today = today or db.today_ist()
    run_at = run_at or db.now_ist()
    try:
        data = fetcher(scheme_code)
    except ApiError as exc:
        log.error("seed fund %s: %s", scheme_code, exc)
        db.log_fetch(conn, "seed", scheme_code, "error", 0, str(exc), run_at)
        return FundRunResult(scheme_code, "error", message=str(exc))
    except Exception as exc:  # never crash the whole run because of one fund
        log.exception("seed fund %s: unexpected error", scheme_code)
        db.log_fetch(conn, "seed", scheme_code, "error", 0, f"unexpected: {exc}", run_at)
        return FundRunResult(scheme_code, "error", message=str(exc))

    db.upsert_fund(conn, scheme_code, data.scheme_name, data.fund_house)
    kept = select_seed_records(data.records, today)
    added = db.insert_navs(conn, scheme_code, kept)
    status = "ok" if added else "no_new_data"
    db.log_fetch(conn, "seed", scheme_code, status, added, None, run_at)
    log.info("seed fund %s: %d rows added", scheme_code, added)
    return FundRunResult(
        scheme_code, status, added,
        first_date=kept[0][0] if kept else None,
        last_date=kept[-1][0] if kept else None,
    )


def seed_all(conn: sqlite3.Connection | None = None, today: date | None = None,
             fetcher: Callable[[int], SchemeData] = fetch_scheme) -> list[FundRunResult]:
    """Seed every configured fund; one fund failing never stops the others."""
    own = conn is None
    conn = conn or db.connect()
    run_at = db.now_ist()
    try:
        return [seed_fund(conn, f["scheme_code"], today, fetcher, run_at) for f in config.FUNDS]
    finally:
        if own:
            conn.close()


def seed_missing(conn: sqlite3.Connection, fetcher: Callable[[int], SchemeData] = fetch_scheme) -> list[FundRunResult]:
    """Seed only funds that have no stored NAVs yet (auto-seed on app/scheduler start)."""
    results = []
    run_at = db.now_ist()
    for f in config.FUNDS:
        if db.count_navs(conn, f["scheme_code"]) == 0:
            results.append(seed_fund(conn, f["scheme_code"], fetcher=fetcher, run_at=run_at))
    return results


def main() -> None:
    """CLI entry point: seed all funds and print one summary line per fund."""
    for result in seed_all():
        print(result.summary())


if __name__ == "__main__":
    main()
