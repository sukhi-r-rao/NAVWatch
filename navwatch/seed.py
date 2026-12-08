"""Seed (v2 section 14): run Flow A for the first 30 days, plus the knowledge and intent chunks.

`python -m navwatch.seed` — safe to run again: stable ids and skip-if-unchanged mean a second
run adds nothing.

Flow A:  Load (loader) → Clean (cleaner) → Chunk (chunker) → Embed (embedder) → Store (vectordb)
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from typing import Callable

from . import chunker, cleaner, config, loader
from .vectordb import INTENTS, KNOWLEDGE, NAV_RECORDS, VectorStore, get_store

log = config.get_logger("navwatch.seed")

Fetcher = Callable[[int], dict]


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
        """One-line summary, e.g. '118989 HDFC Mid Cap: 20 rows added (06-11-2026 to 07-12-2026)'."""
        name = config.FUNDS_BY_CODE[self.scheme_code]["short_name"]
        if self.status == "error":
            return f"{self.scheme_code} {name}: error – {self.message}"
        span = f" ({self.first_date:%d-%m-%Y} to {self.last_date:%d-%m-%Y})" if self.first_date and self.last_date else ""
        return f"{self.scheme_code} {name}: {self.rows_added} rows added{span}"


def store_records(store: VectorStore, scheme_code: int, records: list[cleaner.CleanRecord], run_at: datetime) -> int:
    """Chunk, embed and store clean records, then rebuild the weekly chunk of every touched week.
    Returns the number of new daily chunks."""
    stamp = run_at.isoformat(timespec="seconds")
    added = store.add_new(NAV_RECORDS, [chunker.daily_chunk(r, fetched_at=stamp) for r in records])
    weeks = {chunker.week_of(r.date)[0] for r in records}
    store.add_new(NAV_RECORDS, chunker.weekly_chunks(scheme_code, store.get_navs(scheme_code), weeks))
    return added


def seed_fund(store: VectorStore, scheme_code: int, today: date | None = None,
              fetcher: Fetcher = loader.fetch_fund, run_at: datetime | None = None) -> FundRunResult:
    """Load the last 30 days (+ anchor) of one fund; logs to run_log with job 'seed'."""
    today = today or config.today_ist()
    run_at = run_at or config.now_ist()
    try:
        raw = fetcher(scheme_code)
        records = cleaner.clean(raw["data"], scheme_code, today, cleaner.SEED)
        added = store_records(store, scheme_code, records, run_at)
    except loader.LoadError as exc:
        log.error("seed fund %s: %s", scheme_code, exc)
        store.log_run(run_at, "seed", scheme_code, "error", 0, str(exc))
        return FundRunResult(scheme_code, "error", message=str(exc))
    except Exception as exc:  # one fund failing never stops the others
        log.exception("seed fund %s: unexpected error", scheme_code)
        store.log_run(run_at, "seed", scheme_code, "error", 0, f"unexpected: {exc}")
        return FundRunResult(scheme_code, "error", message=str(exc))
    status = "ok" if added else "no_new_data"
    store.log_run(run_at, "seed", scheme_code, status, added)
    log.info("seed fund %s: %d daily chunks added", scheme_code, added)
    return FundRunResult(scheme_code, status, added,
                         first_date=records[0].date if records else None,
                         last_date=records[-1].date if records else None)


def seed_reference(store: VectorStore) -> tuple[int, int]:
    """Store the knowledge and intent chunks (re-embedding only what changed). Returns new counts."""
    kb, intents = chunker.knowledge_chunks(), chunker.intent_chunks()
    new = store.add_new(KNOWLEDGE, kb), store.add_new(INTENTS, intents)
    store.delete_missing(KNOWLEDGE, {c.id for c in kb})
    store.delete_missing(INTENTS, {c.id for c in intents})
    return new


def seed_all(store: VectorStore | None = None, today: date | None = None,
             fetcher: Fetcher = loader.fetch_fund) -> list[FundRunResult]:
    """Seed the knowledge base, the intent examples and every configured fund."""
    store = store or get_store()
    seed_reference(store)
    run_at = config.now_ist()
    return [seed_fund(store, f["scheme_code"], today, fetcher, run_at) for f in config.FUNDS]


def seed_missing(store: VectorStore, fetcher: Fetcher = loader.fetch_fund) -> list[FundRunResult]:
    """Make sure knowledge and intents are stored, and seed funds that have no NAVs yet."""
    seed_reference(store)
    run_at = config.now_ist()
    return [seed_fund(store, f["scheme_code"], fetcher=fetcher, run_at=run_at)
            for f in config.FUNDS if store.latest_date(f["scheme_code"]) is None]


def main() -> None:
    """CLI: seed everything and print one summary line per fund."""
    store = get_store()
    results = seed_all(store)
    for r in results:
        print(r.summary())
    print(f"collections: nav_records={store.count(NAV_RECORDS)}, knowledge={store.count(KNOWLEDGE)}, "
          f"intents={store.count(INTENTS)}, run_log={store.count('run_log')}")


if __name__ == "__main__":
    main()
