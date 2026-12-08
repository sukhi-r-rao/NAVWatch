"""Phase 2 – Clean (v2 section 7)."""

from datetime import date
from decimal import Decimal

import pytest

from navwatch import calculations as calc
from navwatch import cleaner
from tests.conftest import DATASET_CSV, load_fixture

MESSY = [
    {"date": "03-12-2026", "nav": "103.2000"},
    {"date": "01-12-2026", "nav": "N.A."},       # not a number → dropped
    {"date": "02-12-2026", "nav": "0"},          # zero → dropped
    {"date": "04-12-2026", "nav": "103.0000"},
    {"date": "31-02-2026", "nav": "99.0"},       # impossible date → dropped
    {"date": "30-11-2026", "nav": "100.4000"},
    {"date": "04-12-2026", "nav": "999.0000"},   # duplicate date → first kept
    {"date": "27-11-2026", "nav": "100.0000"},
    {"date": "", "nav": "1"},                    # empty date → dropped
    {"date": "26-11-2026", "nav": "-5"},         # negative → dropped
]


def dataset_rows():
    """Section 17.1 as MFapi rows, newest first like the real API."""
    rows = [{"date": date.fromisoformat(d).strftime("%d-%m-%Y"), "nav": n} for d, n in (l.split(",") for l in DATASET_CSV.split())]
    return list(reversed(rows))


def test_messy_rows_are_cleaned_and_sorted():
    out = cleaner.clean(MESSY, 118989, today=date(2026, 12, 4))
    assert [r.date for r in out] == [date(2026, 11, 27), date(2026, 11, 30), date(2026, 12, 3), date(2026, 12, 4)]
    assert out[-1].nav == Decimal("103.0000")          # the first of the duplicate dates is kept
    assert all(isinstance(r.nav, Decimal) for r in out)
    assert out[0].daily_change_pct is None and out[1].daily_change_pct == Decimal("0.4")


def test_seed_window_keeps_today_minus_30_and_one_anchor():
    rows = dataset_rows()
    out = cleaner.clean(rows, 118989, today=date(2026, 12, 10), days=14)  # window starts 26 Nov
    assert out[0].date == date(2026, 11, 25) and out[0].is_anchor and out[0].daily_change_pct is None
    assert out[1].date == date(2026, 11, 26) and not out[1].is_anchor
    assert [r.date for r in out if not r.is_anchor][0] == date(2026, 11, 26)
    assert sum(r.is_anchor for r in out) == 1


def test_section_17_daily_change_on_monday_compares_with_friday():
    out = {r.date: r for r in cleaner.clean(dataset_rows(), 999999, today=date(2026, 12, 4))}
    monday = out[date(2026, 11, 30)]
    assert monday.prev_date == date(2026, 11, 27)
    assert calc.fmt_pct(monday.daily_change_pct) == "+0.40%"
    assert calc.fmt_pct(out[date(2026, 11, 26)].daily_change_pct) == "0.00%"
    assert len(out) == 11 and not any(r.is_anchor for r in out.values())  # 20 Nov is the first record; no anchor


def test_daily_mode_returns_only_new_dates():
    previous = (date(2026, 12, 1), Decimal("101.4000"))
    out = cleaner.clean(dataset_rows(), 118989, today=date(2026, 12, 4), mode="daily", previous=previous)
    assert [r.date for r in out] == [date(2026, 12, 2), date(2026, 12, 3), date(2026, 12, 4)]
    assert out[0].prev_date == date(2026, 12, 1)
    assert calc.fmt_pct(out[0].daily_change_pct) == "-0.39%"


def test_daily_mode_with_nothing_new_is_empty():
    previous = (date(2026, 12, 4), Decimal("103.0000"))
    assert cleaner.clean(dataset_rows(), 118989, today=date(2026, 12, 6), mode="daily", previous=previous) == []


def test_real_fund_has_about_21_rows_plus_anchor():
    raw = load_fixture("118989.json")["data"]
    out = cleaner.clean(raw, 118989, today=date(2026, 12, 7))
    assert out[0].is_anchor and 19 <= len(out) - 1 <= 23


def test_bad_mode_is_rejected():
    with pytest.raises(ValueError):
        cleaner.clean([], 118989, date(2026, 12, 4), mode="weekly")
