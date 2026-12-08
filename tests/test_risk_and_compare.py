"""Section 16.2: risk figures, indexed values and the comparison row."""

from datetime import date
from decimal import Decimal

from navwatch import calculations as calc
from navwatch import config


def test_volatility(records):
    r = calc.risk_metrics(records)
    assert str(r.volatility).startswith("1.38222")
    assert calc.fmt_pct(r.volatility, signed=False) == "1.38%"


def test_max_drawdown_and_tie(records):
    r = calc.risk_metrics(records)
    assert calc.fmt_pct(r.max_drawdown) == "-2.53%"
    assert r.peak_date == date(2026, 11, 25)  # 26 Nov tie does not move the peak
    assert r.peak_nav == Decimal("102.6000")
    assert r.trough_date == date(2026, 11, 27) and r.trough_nav == Decimal("100.0000")


def test_best_and_worst_day(records):
    r = calc.risk_metrics(records)
    assert (calc.fmt_pct(r.best.pct), r.best.date) == ("+2.18%", date(2026, 12, 3))
    assert (calc.fmt_pct(r.worst.pct), r.worst.date) == ("-2.53%", date(2026, 11, 27))


def test_up_down_flat(records):
    r = calc.risk_metrics(records)
    assert (r.up, r.down, r.flat) == (5, 4, 1)


def test_only_rising_fund_has_zero_drawdown():
    recs = [(date(2026, 12, 1), Decimal(100)), (date(2026, 12, 2), Decimal(101)), (date(2026, 12, 3), Decimal(102))]
    r = calc.risk_metrics(recs)
    assert calc.fmt_pct(r.max_drawdown) == "0.00%"
    assert r.peak_date is None


def test_volatility_needs_two_changes():
    recs = [(date(2026, 12, 1), Decimal(100)), (date(2026, 12, 2), Decimal(101))]
    assert calc.risk_metrics(recs).volatility is None


def test_indexed_value(records):
    series = calc.indexed_series(records)
    assert series[0].date == date(2026, 11, 20) and calc.fmt_indexed(series[0].indexed) == "100.00"
    assert series[-1].date == date(2026, 12, 4) and calc.fmt_indexed(series[-1].indexed) == "103.00"


def test_indexed_starts_inside_window():
    anchor = (date(2026, 11, 1), Decimal(50))  # before end − 30 days: not the base
    recs = [anchor, (date(2026, 11, 20), Decimal(100)), (date(2026, 12, 4), Decimal(110))]
    series = calc.indexed_series(recs)
    assert series[0].date == date(2026, 11, 20)
    assert calc.fmt_indexed(series[-1].indexed) == "110.00"


def test_compare_row(records):
    row = calc.compare_row(118989, records, "1.0")
    assert row.latest_nav == Decimal("103.0000") and row.latest_date == date(2026, 12, 4)
    assert calc.fmt_pct(row.change_7.pct) == "+3.00%"
    assert row.threshold.k == 4
    assert calc.fmt_pct(row.risk.max_drawdown) == "-2.53%"


def test_compare_row_without_data():
    row = calc.compare_row(118989, [], "1.0")
    assert row.latest_nav is None and row.risk is None and "no data" in row.notes


def test_fund_order_is_fixed():
    assert config.SCHEME_CODES == [151750, 118955, 118989, 119016, 130503]
    assert len(set(config.FUND_COLOURS.values())) == 5


def test_no_forecasting_code():
    """G3: calculations.py contains no forecasting, trend-line or moving-average logic."""
    import inspect
    import re

    code_only = re.sub(r'""".*?"""', "", inspect.getsource(calc), flags=re.S)
    for banned in ("forecast", "regression", "moving_average", "polyfit", "trendline", "predict"):
        assert banned not in code_only.lower()
