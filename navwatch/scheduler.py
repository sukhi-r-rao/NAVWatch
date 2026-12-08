"""Daily update job (v2 section 14): Flow A for new dates only.

`python -m navwatch.scheduler`           runs APScheduler (23:30 and 09:00 IST) until Ctrl+C.
`python -m navwatch.scheduler --run-now`  runs the job once (used by GitHub Actions too).

For each fund, in fixed order: latest stored date → Load → Clean ("daily": only dates after it) →
Chunk the new days and rebuild every week that got a new day → Embed → Upsert → log_run.
"""

from __future__ import annotations

import argparse
from datetime import date, datetime

from . import cleaner, config, loader
from .seed import Fetcher, FundRunResult, seed_fund, seed_missing, store_records
from .vectordb import VectorStore, get_store

log = config.get_logger("navwatch.scheduler")


def update_fund(store: VectorStore, scheme_code: int, today: date, fetcher: Fetcher = loader.fetch_fund,
                run_at: datetime | None = None) -> FundRunResult:
    """Add every NAV after the latest stored date (up to today) for one fund."""
    run_at = run_at or config.now_ist()
    latest = store.latest_record(scheme_code)
    if latest is None:  # 1. nothing stored yet: run the seed for this fund and stop
        return seed_fund(store, scheme_code, today, fetcher, run_at)
    try:
        raw = fetcher(scheme_code)                                                   # 2. Load
        new = cleaner.clean(raw["data"], scheme_code, today, cleaner.DAILY, previous=latest)  # 3. Clean
        if not new:                                                                  # 4. weekend / holiday
            store.log_run(run_at, "daily", scheme_code, "no_new_data", 0)
            log.info("daily fund %s: no new NAV", scheme_code)
            return FundRunResult(scheme_code, "no_new_data")
        added = store_records(store, scheme_code, new, run_at)                       # 5–6. Chunk, Embed, Upsert
    except loader.LoadError as exc:
        log.error("daily fund %s: %s", scheme_code, exc)
        store.log_run(run_at, "daily", scheme_code, "error", 0, str(exc))
        return FundRunResult(scheme_code, "error", message=str(exc))
    except Exception as exc:  # one fund failing never stops the others
        log.exception("daily fund %s: unexpected error", scheme_code)
        store.log_run(run_at, "daily", scheme_code, "error", 0, f"unexpected: {exc}")
        return FundRunResult(scheme_code, "error", message=str(exc))
    store.log_run(run_at, "daily", scheme_code, "ok", added)                         # 7. log_run
    log.info("daily fund %s: %d rows added", scheme_code, added)
    return FundRunResult(scheme_code, "ok", added, first_date=new[0].date, last_date=new[-1].date)


def run_daily_job(store: VectorStore | None = None, today: date | None = None,
                  fetcher: Fetcher = loader.fetch_fund, run_at: datetime | None = None) -> list[FundRunResult]:
    """Run the nightly update for all 5 funds; returns one result per fund."""
    store = store or get_store()
    today = today or config.today_ist()
    run_at = run_at or config.now_ist()  # one timestamp groups this run's run_log entries
    log.info("daily job started for %s", today.isoformat())
    return [update_fund(store, f["scheme_code"], today, fetcher, run_at) for f in config.FUNDS]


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

    store = get_store()
    for r in seed_missing(store):  # knowledge + intents, and any fund with no data yet
        print("seed:", r.summary())
    if args.run_now:
        for r in run_daily_job(store):
            print(f"{r.summary()} [{r.status}]")
        export_snapshots()
        return
    start_scheduler()


if __name__ == "__main__":
    main()
