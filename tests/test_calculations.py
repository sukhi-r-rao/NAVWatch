"""Section 16.2: change, daily change, threshold and formatting on the fixed dataset."""

from datetime import date
from decimal import Decimal

import pytest

from navwatch import calculations as calc


def test_end_date(records):
    assert calc.end_date(records) == date(2026, 12, 4)
    assert calc.sort_records(records)[-1][1] == Decimal("103.0000")


def test_one_day_change(records):
    r = calc.change_over_period(records, 1)
    assert (r.start_date, r.end_date) == (date(2026, 12, 3), date(2026, 12, 4))
    assert calc.fmt_rupee_change(r.change) == "-₹0.2000"
    assert calc.fmt_pct(r.pct) == "-0.19%"


def test_seven_day_change(records):
    r = calc.change_over_period(records, 7)
    assert r.start_date == date(2026, 11, 27) and r.start_nav == Decimal("100.0000")
    assert calc.fmt_rupee_change(r.change) == "+₹3.0000"
    assert calc.fmt_pct(r.pct) == "+3.00%"
    assert r.partial is False


def test_fourteen_day_change(records):
    r = calc.change_over_period(records, 14)
    assert r.start_date == date(2026, 11, 20)
    assert calc.fmt_pct(r.pct) == "+3.00%" and r.partial is False


def test_thirty_day_change_is_partial(records):
    r = calc.change_over_period(records, 30)
    assert r.target_start == date(2026, 11, 4)
    assert r.start_date == date(2026, 11, 20)
    assert calc.fmt_pct(r.pct) == "+3.00%" and r.partial is True


def test_period_over_30_refused(records):
    with pytest.raises(calc.PeriodTooLong):
        calc.change_over_period(records, 31)


def test_daily_change_uses_previous_business_day(records):
    changes = {c.date: c for c in calc.daily_changes(records)}
    monday = changes[date(2026, 11, 30)]
    assert monday.prev_date == date(2026, 11, 27)  # Friday, not Sunday 29 Nov
    assert calc.fmt_pct(monday.pct) == "+0.40%"


def test_flat_day_shows_zero(records):
    changes = {c.date: c for c in calc.daily_changes(records)}
    assert calc.fmt_pct(changes[date(2026, 11, 26)].pct) == "0.00%"


def test_ten_daily_changes(records):
    assert len(calc.daily_changes(records)) == 10
    assert len(calc.window_daily_changes(records)) == 10


def _crossed(records, t):
    return calc.threshold_days(records, t)


def test_threshold_1pct(records):
    r = _crossed(records, "1.0")
    assert (r.k, r.m) == (4, 10)
    got = [(c.date, calc.fmt_pct(c.pct)) for c in reversed(r.crossed)]
    assert got == [(date(2026, 11, 23), "+1.00%"), (date(2026, 11, 25), "+2.09%"),
                   (date(2026, 11, 27), "-2.53%"), (date(2026, 12, 3), "+2.18%")]


def test_threshold_boundary_uses_unrounded_value(records):
    r = _crossed(records, "1.0")
    dec1 = next(c for c in calc.daily_changes(records) if c.date == date(2026, 12, 1))
    assert calc.fmt_pct(dec1.pct) == "+1.00%"  # displays as 1.00 ...
    assert dec1.pct < 1  # ... but is 0.99601...
    assert date(2026, 12, 1) not in [c.date for c in r.crossed]


def test_threshold_2pct(records):
    r = _crossed(records, "2.0")
    assert r.k == 3
    assert sorted(c.date for c in r.crossed) == [date(2026, 11, 25), date(2026, 11, 27), date(2026, 12, 3)]


def test_threshold_25pct(records):
    r = _crossed(records, "2.5")
    assert r.k == 1 and r.crossed[0].date == date(2026, 11, 27) and r.crossed[0].direction == "Down"


def test_threshold_3pct_none(records):
    r = _crossed(records, "3.0")
    assert r.k == 0
    assert calc.fmt_pct(r.biggest.pct) == "-2.53%" and r.biggest.date == date(2026, 11, 27)


def test_threshold_rows_newest_first(records):
    r = _crossed(records, "1.0")
    assert [c.date for c in r.crossed] == sorted((c.date for c in r.crossed), reverse=True)


def test_not_enough_data():
    with pytest.raises(calc.NotEnoughData):
        calc.change_over_period([(date(2026, 12, 4), Decimal("10"))], 7)
    with pytest.raises(calc.NotEnoughData):
        calc.change_over_period([], 1)


def test_formatting():
    assert calc.fmt_pct(Decimal("1.431157")) == "+1.43%"
    assert calc.fmt_pct(Decimal("-0.865")) == "-0.87%"  # ROUND_HALF_UP
    assert calc.fmt_pct(Decimal("0")) == "0.00%"
    assert calc.fmt_pct(Decimal("-0.001")) == "0.00%"
    assert calc.fmt_nav(Decimal("96.35960")) == "₹96.3596"
    assert calc.fmt_nav(Decimal("2439.12345")) == "₹2,439.1235"
    assert calc.fmt_rupee_change(Decimal("1.3596")) == "+₹1.3596"
    assert calc.fmt_date(date(2026, 12, 4)) == "04 Dec 2026"


def test_worked_example():
    recs = [(date(2026, 11, 27), Decimal("95.0000")), (date(2026, 12, 4), Decimal("96.3596"))]
    r = calc.change_over_period(recs, 7)
    assert calc.fmt_rupee_change(r.change) == "+₹1.3596"
    assert calc.fmt_pct(r.pct) == "+1.43%"


def test_no_float_used(records):
    r = calc.change_over_period(records, 7)
    assert isinstance(r.pct, Decimal) and isinstance(r.change, Decimal)


def test_section_17_values_from_records_read_out_of_the_vector_db(tmp_path):
    """v2 section 12: calculations take their input from get_daily_records() (exact metadata reads)."""
    from datetime import datetime

    from navwatch import cleaner, config, seed
    from navwatch.vectordb import VectorStore
    from tests.conftest import DATASET_CSV

    rows = [{"date": date.fromisoformat(d).strftime("%d-%m-%Y"), "nav": n} for d, n in (l.split(",") for l in DATASET_CSV.split())]
    store = VectorStore(tmp_path / "chroma")
    seed.store_records(store, 118989, cleaner.clean(rows, 118989, date(2026, 12, 4)), datetime(2026, 12, 4, 23, 30, tzinfo=config.IST))
    recs = [(r["date"], r["nav"]) for r in store.get_daily_records(118989, 20261101, 20261204)]

    assert calc.end_date(recs) == date(2026, 12, 4)
    one = calc.change_over_period(recs, 1)
    assert (calc.fmt_rupee_change(one.change), calc.fmt_pct(one.pct)) == ("-₹0.2000", "-0.19%")
    seven = calc.change_over_period(recs, 7)
    assert seven.start_date == date(2026, 11, 27) and calc.fmt_pct(seven.pct) == "+3.00%" and not seven.partial
    assert calc.change_over_period(recs, 30).partial
    assert sorted(c.date for c in calc.threshold_days(recs, "1.0").crossed) == [date(2026, 11, 23), date(2026, 11, 25), date(2026, 11, 27), date(2026, 12, 3)]
    risk = calc.risk_metrics(recs)
    assert calc.fmt_pct(risk.volatility, signed=False) == "1.38%" and calc.fmt_pct(risk.max_drawdown) == "-2.53%"
    assert (risk.up, risk.down, risk.flat) == (5, 4, 1)
    assert calc.fmt_indexed(calc.indexed_series(recs)[-1].indexed) == "103.00"
