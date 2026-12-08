"""Step 2 – Clean (v2 section 7): parse, validate, de-duplicate, sort, window and add daily changes.

pandas does the table work; every NAV and percentage is a decimal.Decimal (never a float).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

import pandas as pd

from . import calculations as calc
from . import config

log = config.get_logger("navwatch.cleaner")

SEED, DAILY = "seed", "daily"


@dataclass(frozen=True)
class CleanRecord:
    """One clean NAV record (one row per business day)."""

    scheme_code: int
    fund: str
    date: date
    nav: Decimal
    prev_date: date | None
    daily_change_pct: Decimal | None  # None only for the anchor row
    is_anchor: bool


def _to_nav(value: object) -> Decimal | None:
    """Decimal(str(value)) if it is a positive finite number, else None."""
    try:
        nav = Decimal(str(value).strip())
    except (InvalidOperation, ValueError):
        return None
    return nav if nav.is_finite() and nav > 0 else None


def clean(raw_data: list[dict], scheme_code: int, today: date, mode: str = SEED,
          previous: tuple[date, Decimal] | None = None, days: int = config.HISTORY_DAYS) -> list[CleanRecord]:
    """Clean MFapi "data" rows for one fund.

    mode "seed":  rows from today − 30 days to today, plus the single latest row before that (the anchor).
    mode "daily": rows after `previous` (the latest stored record) up to today; `previous` is used
                  only as the earlier value for the first new row's daily change.
    """
    if mode not in (SEED, DAILY):
        raise ValueError(f"mode must be 'seed' or 'daily', not {mode!r}")
    if mode == DAILY and previous is None:
        raise ValueError("daily mode needs the latest stored record as `previous`")
    fund = config.FUNDS_BY_CODE.get(scheme_code, {}).get("short_name", str(scheme_code))

    # 1. Into a DataFrame with columns date, nav.
    df = pd.DataFrame(list(raw_data or []), columns=["date", "nav"])
    # 2. Parse dates (dd-mm-yyyy); drop and log rows that fail.
    df["parsed"] = pd.to_datetime(df["date"].astype(str).str.strip(), format="%d-%m-%Y", errors="coerce")
    for _, row in df[df["parsed"].isna()].iterrows():
        log.warning("fund %s: dropped row with bad date %r", scheme_code, row["date"])
    df = df[df["parsed"].notna()]
    # 3. NAV → Decimal(str(value)); drop and log empty, non-numeric, zero or negative values.
    df = df.assign(dec=[_to_nav(v) for v in df["nav"]])
    for _, row in df[df["dec"].isna()].iterrows():
        log.warning("fund %s: dropped row on %s with bad NAV %r", scheme_code, row["parsed"].date(), row["nav"])
    df = df[df["dec"].notna()]
    # 4. Drop duplicate dates (keep the first occurrence) and log them.
    dup = df["parsed"].duplicated(keep="first")
    for _, row in df[dup].iterrows():
        log.warning("fund %s: dropped duplicate date %s", scheme_code, row["parsed"].date())
    df = df[~dup]
    # 5. Sort by date, oldest first.
    df = df.sort_values("parsed", kind="stable")
    rows: list[tuple[date, Decimal]] = [(ts.date(), nav) for ts, nav in zip(df["parsed"], df["dec"])]

    # 6. Window.
    if mode == SEED:
        start = today - timedelta(days=days)
        before = [r for r in rows if r[0] < start]
        kept = ([before[-1]] if before else []) + [r for r in rows if start <= r[0] <= today]
        has_anchor = bool(before)
    else:
        assert previous is not None
        kept = [previous] + [r for r in rows if previous[0] < r[0] <= today]
        has_anchor = True  # the previous stored record is only a reference, not output

    # 7. Daily change vs the previous row (the previous business day), full Decimal precision.
    out: list[CleanRecord] = []
    for i, (d, nav) in enumerate(kept):
        if i == 0:
            if mode == DAILY:
                continue
            out.append(CleanRecord(scheme_code, fund, d, nav, None, None, is_anchor=has_anchor))
            continue
        pd_, pnav = kept[i - 1]
        out.append(CleanRecord(scheme_code, fund, d, nav, pd_, calc.pct_change(nav, pnav), is_anchor=False))

    # 8. Validate: dates strictly increasing (weekends and holidays simply have no row).
    dates = [r.date for r in out]
    if any(b <= a for a, b in zip(dates, dates[1:])):
        raise ValueError(f"fund {scheme_code}: dates are not strictly increasing after cleaning")
    return out
