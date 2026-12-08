"""Daily update job (section 8).

`python -m navwatch.scheduler`          runs APScheduler (23:30 and 09:00 IST) until Ctrl+C.
`python -m navwatch.scheduler --run-now` runs the job once (used by GitHub Actions too).
"""

from __future__ import annotations

import argparse
import sqlite3
from datetime import date, datetime
from typing import Callable

from . import config, db
from .api_client import ApiError, SchemeData, fetch_scheme
from .seed import FundRunResult, seed_fund

log = config.get_logger("navwatch.scheduler")


def update_fund(conn: sqlite3.Connection, scheme_code: int, today: date,
                fetcher: Callable[[int], SchemeData] = fetch_scheme, run_at: datetime | None = None) -> FundRunResult:
    """Add every NAV after the last stored date (up to today) for one fund."""
    run_at = run_at or db.now_ist()
    last_date = db.get_last_date(conn, scheme_code)
    if last_date is None:
        return seed_fund(conn, scheme_code, today, fetcher, run_at)
    try:
        data = fetcher(scheme_code)
    except ApiError as exc:
        log.error("daily fund %s: %s", scheme_code, exc)
        db.log_fetch(conn, "daily", scheme_code, "error", 0, str(exc), run_at)
        return FundRunResult(scheme_code, "error", message=str(exc))
    except Exception as exc:
        log.exception("daily fund %s: unexpected error", scheme_code)
        db.log_fetch(conn, "daily", scheme_code, "error", 0, f"unexpected: {exc}", run_at)
        return FundRunResult(scheme_code, "error", message=str(exc))

    db.upsert_fund(conn, scheme_code, data.scheme_name, data.fund_house)
    new = [(d, n) for d, n in data.records if last_date < d <= today]
    added = db.insert_navs(conn, scheme_code, new)
    status = "ok" if added else "no_new_data"
    db.log_fetch(conn, "daily", scheme_code, status, added, None, run_at)
    log.info("daily fund %s: %s, %d rows added", scheme_code, status, added)
    return FundRunResult(scheme_code, status, added,
                         first_date=new[0][0] if new else None, last_date=new[-1][0] if new else None)


def run_daily_job(conn: sqlite3.Connection | None = None, today: date | None = None,
                  fetcher: Callable[[int], SchemeData] = fetch_scheme) -> list[FundRunResult]:
    """Run the nightly update for all 5 funds; returns one result per fund."""
    own = conn is None
    conn = conn or db.connect()
    today = today or db.today_ist()
    run_at = db.now_ist()  # one timestamp groups this run's fetch_log rows
    log.info("daily job started for %s", today.isoformat())
    try:
        return [update_fund(conn, f["scheme_code"], today, fetcher, run_at) for f in config.FUNDS]
    finally:
        if own:
            conn.close()


def export_snapshots() -> None:
    """Rewrite the website's snapshot files so the landing page and fallbacks show the new NAVs."""
    try:
        from .export_snapshot import export

        path = export()
        log.info("snapshots written: %s", path)
    except Exception:  # a snapshot problem must never undo or block the NAV update itself
        log.exception("snapshot export failed")


def scheduled_job() -> list[FundRunResult]:
    """One scheduled run: fetch new NAVs, then refresh the website snapshots."""
    results = run_daily_job()
    export_snapshots()
    return results


def _hm(value: str) -> tuple[int, int]:
    h, m = value.split(":")
    return int(h), int(m)


def start_scheduler() -> None:
    """Start the blocking APScheduler with the main and catch-up runs (Asia/Kolkata)."""
    from apscheduler.schedulers.blocking import BlockingScheduler
    from apscheduler.triggers.cron import CronTrigger

    sched = BlockingScheduler(timezone=config.TIMEZONE,
                              job_defaults={"misfire_grace_time": 3600, "coalesce": True})
    for job_id, run_time in (("main_run", config.DAILY_RUN_TIME), ("catchup_run", config.CATCHUP_RUN_TIME)):
        h, m = _hm(run_time)
        sched.add_job(scheduled_job, CronTrigger(hour=h, minute=m, timezone=config.TIMEZONE),
                      id=job_id, misfire_grace_time=3600, coalesce=True)
    # Catch up straight away, so data missed while this machine was off is filled in now (section 8).
    for r in scheduled_job():
        print(f"start-up catch-up: {r.summary()} [{r.status}]")
    print(f"NAVWatch scheduler running: daily at {config.DAILY_RUN_TIME} and {config.CATCHUP_RUN_TIME} IST. "
          "Press Ctrl+C to stop.")
    try:
        sched.start()
    except (KeyboardInterrupt, SystemExit):
        print("Scheduler stopped.")


def main(argv: list[str] | None = None) -> None:
    """CLI entry point."""
    parser = argparse.ArgumentParser(description="NAVWatch daily NAV update job")
    parser.add_argument("--run-now", action="store_true", help="run the update job once and exit")
    args = parser.parse_args(argv)

    conn = db.connect()
    try:
        from .seed import seed_missing

        for r in seed_missing(conn):  # auto-seed any fund with no data yet
            print("seed:", r.summary())
        if args.run_now:
            for r in run_daily_job(conn):
                print(f"{r.summary()} [{r.status}]")
            export_snapshots()
            return
    finally:
        conn.close()
    start_scheduler()


if __name__ == "__main__":
    main()
