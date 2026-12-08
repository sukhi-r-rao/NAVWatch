"""All NAVWatch maths (sections 9 and 11) as pure functions over (date, Decimal) records.

Nothing here calls the API, the database or the UI. Every number the app shows comes from here.
There is deliberately no forecasting, trend-line, moving-average or regression logic (G3).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Sequence

from . import config

Record = tuple[date, Decimal]
HUNDRED = Decimal(100)
MAX_PERIOD_DAYS = config.HISTORY_DAYS
_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


class NotEnoughData(Exception):
    """Raised when there are too few records to calculate something."""


class PeriodTooLong(Exception):
    """Raised when a period longer than 30 days is requested."""


# --------------------------------------------------------------------------- results


@dataclass(frozen=True)
class DailyChange:
    """Change of one record versus the previous stored record (previous business day)."""

    date: date
    nav: Decimal
    prev_date: date
    prev_nav: Decimal
    change: Decimal
    pct: Decimal

    @property
    def direction(self) -> str:
        """'Up', 'Down' or 'Flat' from the unrounded change."""
        return "Up" if self.pct > 0 else "Down" if self.pct < 0 else "Flat"


@dataclass(frozen=True)
class ChangeResult:
    """Change of a fund's NAV over a period counted back from end_date."""

    period_days: int
    target_start: date
    start_date: date
    start_nav: Decimal
    end_date: date
    end_nav: Decimal
    change: Decimal
    pct: Decimal
    partial: bool


@dataclass(frozen=True)
class ThresholdResult:
    """Days in the 30-day window whose |daily change %| >= threshold."""

    threshold: Decimal
    crossed: list[DailyChange]  # newest first
    considered: list[DailyChange]  # all daily changes in the window, oldest first
    first_date: date
    end_date: date
    biggest: DailyChange | None  # largest absolute move in the window

    @property
    def k(self) -> int:
        """Number of days that crossed."""
        return len(self.crossed)

    @property
    def m(self) -> int:
        """Number of trading days with a daily change in the window."""
        return len(self.considered)


@dataclass(frozen=True)
class RiskResult:
    """Past-only risk figures over the 30-day window (section 9.6)."""

    first_date: date
    end_date: date
    changes: list[DailyChange]
    volatility: Decimal | None  # None = not enough data (fewer than 2 daily changes)
    max_drawdown: Decimal
    peak_date: date | None
    peak_nav: Decimal | None
    trough_date: date | None
    trough_nav: Decimal | None
    best: DailyChange | None
    worst: DailyChange | None
    up: int
    down: int
    flat: int
    mean: Decimal | None = None


@dataclass(frozen=True)
class IndexedPoint:
    """One point of a fund's NAV rescaled to start at 100."""

    date: date
    nav: Decimal
    indexed: Decimal


@dataclass
class CompareRow:
    """One row of the fund comparison table (section 11.2)."""

    scheme_code: int
    latest_date: date | None = None
    latest_nav: Decimal | None = None
    change_7: ChangeResult | None = None
    change_30: ChangeResult | None = None
    risk: RiskResult | None = None
    threshold: ThresholdResult | None = None
    notes: list[str] = field(default_factory=list)


# --------------------------------------------------------------------------- helpers


def sort_records(records: Sequence[Record]) -> list[Record]:
    """Return records sorted by date, oldest first."""
    return sorted(records, key=lambda r: r[0])


def end_date(records: Sequence[Record]) -> date:
    """Reference date: the latest stored NAV date (not today's date)."""
    if not records:
        raise NotEnoughData("no records")
    return max(r[0] for r in records)


def pct_change(new: Decimal, old: Decimal) -> Decimal:
    """(new − old) ÷ old × 100 at full Decimal precision."""
    return (new - old) / old * HUNDRED


def window_start(end: date, days: int = config.HISTORY_DAYS) -> date:
    """First date of the window that ends on `end` (inclusive)."""
    return end - timedelta(days=days)


def window_records(records: Sequence[Record], days: int = config.HISTORY_DAYS) -> list[Record]:
    """Records whose date is between end_date − days and end_date, both inclusive."""
    recs = sort_records(records)
    if not recs:
        return []
    start = window_start(recs[-1][0], days)
    return [r for r in recs if r[0] >= start]


def daily_changes(records: Sequence[Record]) -> list[DailyChange]:
    """Daily change % of every record vs the stored record just before it (oldest first)."""
    recs = sort_records(records)
    out = []
    for (pd, pn), (d, n) in zip(recs, recs[1:]):
        out.append(DailyChange(d, n, pd, pn, n - pn, pct_change(n, pn)))
    return out


def window_daily_changes(records: Sequence[Record], days: int = config.HISTORY_DAYS) -> list[DailyChange]:
    """Daily changes whose date falls in the 30-day window (may compare with the anchor record)."""
    recs = sort_records(records)
    if not recs:
        return []
    start = window_start(recs[-1][0], days)
    return [c for c in daily_changes(recs) if c.date >= start]


# --------------------------------------------------------------------------- 9.2 change


def change_over_period(records: Sequence[Record], n_days: int) -> ChangeResult:
    """Change and change % over N calendar days back from end_date (N=1 = latest vs previous record)."""
    if n_days > MAX_PERIOD_DAYS:
        raise PeriodTooLong(n_days)
    if n_days < 1:
        raise ValueError("period must be at least 1 day")
    recs = sort_records(records)
    if len(recs) < 2:
        raise NotEnoughData("fewer than 2 records")
    end_d, end_nav = recs[-1]
    if n_days == 1:  # special case: "today", "daily", "yesterday", "last day"
        start_d, start_nav = recs[-2]
        target = start_d
        partial = False
    else:
        target = end_d - timedelta(days=n_days)
        candidates = [r for r in recs if r[0] <= target]
        if candidates:
            start_d, start_nav = candidates[-1]
            partial = False
        else:
            start_d, start_nav = recs[0]
            partial = True
    return ChangeResult(n_days, target, start_d, start_nav, end_d, end_nav,
                        end_nav - start_nav, pct_change(end_nav, start_nav), partial)


# --------------------------------------------------------------------------- 11.1 threshold


def threshold_days(records: Sequence[Record], threshold: Decimal | float | str,
                   days: int = config.HISTORY_DAYS) -> ThresholdResult:
    """Days in the window where |daily change %| >= threshold (unrounded comparison)."""
    t = threshold if isinstance(threshold, Decimal) else Decimal(str(threshold))
    win = window_records(records, days)
    changes = window_daily_changes(records, days)
    if not win or not changes:
        raise NotEnoughData("no daily changes in window")
    crossed = sorted((c for c in changes if abs(c.pct) >= t), key=lambda c: c.date, reverse=True)
    biggest = max(changes, key=lambda c: (abs(c.pct), c.date))
    return ThresholdResult(t, crossed, changes, win[0][0], win[-1][0], biggest)


# --------------------------------------------------------------------------- 9.6 risk


def sample_std(values: Sequence[Decimal]) -> tuple[Decimal, Decimal]:
    """(sample standard deviation with n − 1, mean) of values, using Decimal.sqrt()."""
    n = len(values)
    if n < 2:
        raise NotEnoughData("need at least 2 values")
    mean = sum(values, Decimal(0)) / n
    var = sum(((x - mean) ** 2 for x in values), Decimal(0)) / (n - 1)
    return var.sqrt(), mean


def max_drawdown(records: Sequence[Record]) -> tuple[Decimal, Record | None, Record | None]:
    """Most negative (NAV − running peak) ÷ peak × 100; ties keep the earlier peak date."""
    recs = sort_records(records)
    if not recs:
        raise NotEnoughData("no records")
    peak = recs[0]
    worst = Decimal(0)
    worst_peak = worst_trough = None
    for rec in recs:
        if rec[1] > peak[1]:  # strictly higher: an equal NAV does not move the peak date
            peak = rec
        dd = pct_change(rec[1], peak[1])
        if dd < worst:
            worst, worst_peak, worst_trough = dd, peak, rec
    return worst, worst_peak, worst_trough


def risk_metrics(records: Sequence[Record], days: int = config.HISTORY_DAYS) -> RiskResult:
    """Volatility, max drawdown, best/worst day and up/down/flat counts over the past 30 days."""
    win = window_records(records, days)
    changes = window_daily_changes(records, days)
    if len(win) < 2 or not changes:
        raise NotEnoughData("fewer than 2 records in window")
    pcts = [c.pct for c in changes]
    vol = mean = None
    if len(pcts) >= 2:
        vol, mean = sample_std(pcts)
    dd, peak, trough = max_drawdown(win)
    best = max(changes, key=lambda c: (c.pct, c.date))
    worst = min(changes, key=lambda c: (c.pct, -c.date.toordinal()))
    return RiskResult(
        first_date=win[0][0], end_date=win[-1][0], changes=changes, volatility=vol,
        max_drawdown=dd,
        peak_date=peak[0] if peak else None, peak_nav=peak[1] if peak else None,
        trough_date=trough[0] if trough else None, trough_nav=trough[1] if trough else None,
        best=best, worst=worst,
        up=sum(1 for p in pcts if p > 0), down=sum(1 for p in pcts if p < 0), flat=sum(1 for p in pcts if p == 0),
        mean=mean,
    )


# --------------------------------------------------------------------------- 9.7 indexed


def indexed_series(records: Sequence[Record], days: int = config.HISTORY_DAYS) -> list[IndexedPoint]:
    """NAV ÷ first NAV in the window × 100 for every record in the window."""
    win = window_records(records, days)
    if not win:
        return []
    base = win[0][1]
    return [IndexedPoint(d, n, n / base * HUNDRED) for d, n in win]


# --------------------------------------------------------------------------- 11.2 compare


def compare_row(scheme_code: int, records: Sequence[Record], threshold: Decimal | float | str) -> CompareRow:
    """Build one comparison-table row; parts that lack data stay None."""
    recs = sort_records(records)
    row = CompareRow(scheme_code)
    if not recs:
        row.notes.append("no data")
        return row
    row.latest_date, row.latest_nav = recs[-1]
    for attr, n in (("change_7", 7), ("change_30", 30)):
        try:
            setattr(row, attr, change_over_period(recs, n))
        except NotEnoughData:
            pass
    try:
        row.risk = risk_metrics(recs)
    except NotEnoughData:
        pass
    try:
        row.threshold = threshold_days(recs, threshold)
    except NotEnoughData:
        pass
    return row


# --------------------------------------------------------------------------- 9.4 display


def _q(value: Decimal, places: str) -> Decimal:
    """Round a Decimal for display with ROUND_HALF_UP."""
    return value.quantize(Decimal(places), rounding=ROUND_HALF_UP)


def fmt_pct(value: Decimal, signed: bool = True) -> str:
    """Percentage with 2 decimals, e.g. +1.43%, -0.87%, 0.00% (unsigned for volatility)."""
    v = _q(value, "0.01")
    if v == 0:
        return "0.00%"
    if not signed:
        return f"{abs(v):.2f}%"
    return f"+{v:.2f}%" if v > 0 else f"-{abs(v):.2f}%"


def fmt_nav(value: Decimal) -> str:
    """NAV with 4 decimals and the rupee sign, e.g. ₹96.3596 (thousands separated)."""
    return f"₹{_q(value, '0.0001'):,.4f}"


def fmt_rupee_change(value: Decimal) -> str:
    """Absolute change with sign, e.g. +₹1.3596, -₹0.2000, ₹0.0000."""
    v = _q(value, "0.0001")
    if v == 0:
        return "₹0.0000"
    return f"+₹{v:,.4f}" if v > 0 else f"-₹{abs(v):,.4f}"


def fmt_indexed(value: Decimal) -> str:
    """Indexed value with 2 decimals, e.g. 103.00."""
    return f"{_q(value, '0.01'):.2f}"


def fmt_date(d: date) -> str:
    """Date as DD Mon YYYY, e.g. 04 Dec 2026 (locale independent)."""
    return f"{d.day:02d} {_MONTHS[d.month - 1]} {d.year}"


def fmt_exact(value: Decimal) -> str:
    """Exact NAV string as stored (no rounding)."""
    return format(value, "f")
