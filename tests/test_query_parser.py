"""Sections 16.2–16.3: rule-based parser outcomes."""

from decimal import Decimal

import pytest

from navwatch import config
from navwatch import query_parser as qp

MID, DEF, SMALL, SHORT, FLEXI = 118989, 151750, 130503, 119016, 118955
SELECTED = MID


def parse(q, selected=SELECTED):
    return qp.rule_parse(q, selected)


@pytest.mark.parametrize("question,kind,codes,period", [
    ("How has this fund's NAV changed this week?", qp.CHANGE, [SELECTED], 7),
    ("Mid cap returns last 10 days", qp.CHANGE, [MID], 10),
    ("How did the defence fund do today?", qp.CHANGE, [DEF], 1),
    ("How have all funds moved this month?", qp.CHANGE, config.SCHEME_CODES, 30),
    ("What is the latest NAV of the short term fund?", qp.LATEST, [SHORT], None),
    ("How volatile is the mid cap fund?", qp.RISK, [MID], 30),
    ("What was the worst day for defence?", qp.RISK, [DEF], 30),
    ("Compare all funds this month", qp.COMPARE, config.SCHEME_CODES, 30),
    ("Compare small cap vs mid cap this week", qp.COMPARE, [MID, SMALL], 7),
])
def test_question_types(question, kind, codes, period):
    p = parse(question)
    assert p.kind == kind
    assert p.scheme_codes == codes
    if period is not None:
        assert p.period_days == period


def test_selected_fund_used_when_none_named():
    assert parse("How has this fund's NAV changed this week?", selected=FLEXI).scheme_codes == [FLEXI]


def test_threshold_with_number():
    p = parse("Which days crossed 2%?")
    assert p.kind == qp.THRESHOLD and p.threshold == Decimal("2") and p.scheme_codes == [SELECTED]


def test_threshold_percent_word():
    p = parse("Show days it moved more than 0.5 percent")
    assert p.kind == qp.THRESHOLD and p.threshold == Decimal("0.5")


def test_show_alerts_uses_sidebar_value():
    p = parse("Show alerts")
    assert p.kind == qp.THRESHOLD and p.threshold is None


def test_threshold_out_of_range():
    assert parse("Days flexi cap moved more than 15 percent").kind == qp.BAD_THRESHOLD


def test_period_too_long():
    assert parse("NAV change in the last 90 days").kind == qp.PERIOD_TOO_LONG
    assert parse("How has the fund changed this year?").kind == qp.PERIOD_TOO_LONG


@pytest.mark.parametrize("question,kind", [
    ("Will HDFC go up next week?", qp.PREDICTION),
    ("Forecast the NAV for December", qp.PREDICTION),
    ("Should I buy HDFC Small Cap?", qp.ADVICE),
    ("Is the small cap fund risky to invest in?", qp.ADVICE),  # advice runs before risk
    ("Who won the cricket match?", qp.OFF_TOPIC),
    ("Write me a poem", qp.OFF_TOPIC),
    ("", qp.EMPTY),
    ("   ", qp.EMPTY),
])
def test_refusal_kinds(question, kind):
    assert parse(question).kind == kind


def test_whole_word_matching():
    assert qp.find_alias_funds("is the debtor fund ok") == []  # "debt" not inside "debtor"
    assert not qp.contains_any("any update?", ["up"])  # "up" not inside "update"
    assert qp.is_advice_request("is he a seller") is False


def test_hdfc_alone_is_not_an_alias():
    assert qp.find_alias_funds("HDFC fund NAV") == []


def test_aliases():
    assert qp.find_alias_funds("equity fund") == [FLEXI]
    assert qp.find_alias_funds("DEFENSE and smallcap") == [DEF, SMALL]


def test_fortnight_and_two_weeks():
    assert parse("How has it changed over a fortnight?").period_days == 14
    assert parse("NAV change in 2 weeks").period_days == 14


def test_default_period_is_seven():
    assert parse("How has the mid cap NAV changed?").period_days == 7
