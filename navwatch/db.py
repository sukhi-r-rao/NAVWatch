"""SQLite storage: create tables, insert NAVs, read history and the fetch log (section 6)."""

from __future__ import annotations

import sqlite3
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from zoneinfo import ZoneInfo

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS funds (
    scheme_code   INTEGER PRIMARY KEY,
    official_name TEXT NOT NULL,
    short_name    TEXT NOT NULL,
    fund_house    TEXT
);
CREATE TABLE IF NOT EXISTS nav_history (
    scheme_code INTEGER NOT NULL REFERENCES funds(scheme_code),
    nav_date    TEXT    NOT NULL,   -- ISO format YYYY-MM-DD
    nav         TEXT    NOT NULL,   -- exact decimal string, e.g. '96.35960'
    fetched_at  TEXT    NOT NULL,   -- ISO datetime in IST when the row was saved
    PRIMARY KEY (scheme_code, nav_date)
);
CREATE TABLE IF NOT EXISTS fetch_log (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    run_at       TEXT NOT NULL,     -- ISO datetime in IST
    job          TEXT NOT NULL,     -- 'seed' or 'daily'
    scheme_code  INTEGER NOT NULL,
    status       TEXT NOT NULL,     -- 'ok', 'no_new_data' or 'error'
    rows_added   INTEGER NOT NULL DEFAULT 0,
    message      TEXT               -- error text, or NULL
);
"""

IST = ZoneInfo(config.TIMEZONE)


def now_ist() -> datetime:
    """Current date and time in IST."""
    return datetime.now(IST)


def today_ist() -> date:
    """Current date in IST."""
    return now_ist().date()


def connect(path: str | Path | None = None, read_only: bool = False) -> sqlite3.Connection:
    """Open the database, creating the file and tables if needed (unless read-only)."""
    p = Path(path) if path else config.db_path()
    if read_only:
        conn = sqlite3.connect(f"{p.resolve().as_uri()}?mode=ro", uri=True, check_same_thread=False)
    else:
        p.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(p, check_same_thread=False)
        conn.executescript(SCHEMA)
        conn.commit()
    conn.row_factory = sqlite3.Row
    return conn


def upsert_fund(conn: sqlite3.Connection, scheme_code: int, official_name: str, fund_house: str | None) -> None:
    """Insert or update a fund's row in the funds table."""
    short = config.FUNDS_BY_CODE.get(scheme_code, {}).get("short_name", official_name)
    conn.execute(
        """INSERT INTO funds (scheme_code, official_name, short_name, fund_house)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(scheme_code) DO UPDATE SET official_name = excluded.official_name,
               short_name = excluded.short_name, fund_house = excluded.fund_house""",
        (scheme_code, official_name, short, fund_house),
    )
    conn.commit()


def ensure_fund_row(conn: sqlite3.Connection, scheme_code: int) -> None:
    """Make sure a funds row exists (placeholder name until the API supplies one)."""
    short = config.FUNDS_BY_CODE[scheme_code]["short_name"]
    conn.execute(
        "INSERT OR IGNORE INTO funds (scheme_code, official_name, short_name) VALUES (?, ?, ?)",
        (scheme_code, short, short),
    )


def insert_navs(conn: sqlite3.Connection, scheme_code: int, records: list[tuple[date, Decimal]]) -> int:
    """Insert NAV records with INSERT OR IGNORE; returns the number of new rows."""
    fetched_at = now_ist().isoformat(timespec="seconds")
    before = conn.total_changes
    conn.executemany(
        "INSERT OR IGNORE INTO nav_history (scheme_code, nav_date, nav, fetched_at) VALUES (?, ?, ?, ?)",
        [(scheme_code, d.isoformat(), str(nav), fetched_at) for d, nav in records],
    )
    conn.commit()
    return conn.total_changes - before


def get_navs(conn: sqlite3.Connection, scheme_code: int) -> list[tuple[date, Decimal]]:
    """All stored NAVs of a fund as (date, Decimal), oldest first."""
    rows = conn.execute(
        "SELECT nav_date, nav FROM nav_history WHERE scheme_code = ? ORDER BY nav_date", (scheme_code,)
    ).fetchall()
    return [(date.fromisoformat(r["nav_date"]), Decimal(r["nav"])) for r in rows]


def get_last_date(conn: sqlite3.Connection, scheme_code: int) -> date | None:
    """Latest stored NAV date of a fund, or None."""
    row = conn.execute("SELECT MAX(nav_date) AS d FROM nav_history WHERE scheme_code = ?", (scheme_code,)).fetchone()
    return date.fromisoformat(row["d"]) if row and row["d"] else None


def count_navs(conn: sqlite3.Connection, scheme_code: int) -> int:
    """Number of stored NAV rows for a fund."""
    return conn.execute("SELECT COUNT(*) FROM nav_history WHERE scheme_code = ?", (scheme_code,)).fetchone()[0]


def get_fund(conn: sqlite3.Connection, scheme_code: int) -> dict:
    """Fund metadata (official name from the API when known, else the short name)."""
    row = conn.execute("SELECT * FROM funds WHERE scheme_code = ?", (scheme_code,)).fetchone()
    cfg = config.FUNDS_BY_CODE[scheme_code]
    return {
        "scheme_code": scheme_code,
        "short_name": cfg["short_name"],
        "official_name": row["official_name"] if row else cfg["short_name"],
        "fund_house": row["fund_house"] if row else None,
        "groww_url": cfg["groww_url"],
        "colour": config.FUND_COLOURS[scheme_code],
    }


def log_fetch(conn: sqlite3.Connection, job: str, scheme_code: int, status: str, rows_added: int = 0,
              message: str | None = None, run_at: datetime | None = None) -> None:
    """Write one row to fetch_log."""
    conn.execute(
        "INSERT INTO fetch_log (run_at, job, scheme_code, status, rows_added, message) VALUES (?, ?, ?, ?, ?, ?)",
        ((run_at or now_ist()).isoformat(timespec="seconds"), job, scheme_code, status, rows_added, message),
    )
    conn.commit()


def get_fetch_log(conn: sqlite3.Connection, scheme_code: int | None = None, limit: int = 50) -> list[dict]:
    """Most recent fetch_log rows, newest first."""
    if scheme_code is None:
        rows = conn.execute("SELECT * FROM fetch_log ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM fetch_log WHERE scheme_code = ? ORDER BY id DESC LIMIT ?", (scheme_code, limit)
        ).fetchall()
    return [dict(r) for r in rows]


def get_last_run_status(conn: sqlite3.Connection) -> dict | None:
    """Summary of the latest run (all fetch_log rows sharing the newest run_at)."""
    row = conn.execute("SELECT run_at, job FROM fetch_log ORDER BY id DESC LIMIT 1").fetchone()
    if not row:
        return None
    rows = conn.execute("SELECT status, rows_added FROM fetch_log WHERE run_at = ?", (row["run_at"],)).fetchall()
    failed = sum(1 for r in rows if r["status"] == "error")
    added = sum(r["rows_added"] for r in rows)
    if failed:
        status = f"failed for {failed} fund(s)"
    elif added:
        status = f"ok, {added} new NAV(s)"
    else:
        status = "no new data"
    return {"run_at": row["run_at"], "job": row["job"], "failed": failed, "rows_added": added, "status": status}
