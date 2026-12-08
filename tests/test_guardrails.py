"""Phase 7 (v2 section 13): one test per guardrail (G1–G7) plus the exact fixed texts.

Questions go through answer.answer() against a store holding the section 17 dataset for all 5 funds.
"""

import inspect

import pytest

from navwatch import answer, calculations, guardrails, responder
from navwatch import questions as qp

MID = 118989
DISC = "*Past performance doesn't guarantee future returns.*"

QUESTIONS = [
    "How has this fund's NAV changed this week?", "Mid cap returns last 10 days", "How did the defence fund do today?",
    "How have all funds moved this month?", "Which days crossed 2%?", "Show alerts",
    "Days flexi cap moved more than 15 percent", "What is the latest NAV of the short term fund?",
    "NAV change in the last 90 days", "Will HDFC go up next week?", "Forecast the NAV for December",
    "Should I buy HDFC Small Cap?", "Who won the cricket match?", "Write me a poem", "", "How volatile is the mid cap fund?",
    "Compare all funds this month", "Which days crossed 3%?", "What is NAV?", "What does HDFC Defence invest in?",
]


@pytest.fixture
def ask(section17_store):
    return lambda q, selected=MID: answer.answer(q, selected, 1.0, store=section17_store)


# G1 – every number comes from calculations.py (spot check vs. a direct calculation)
def test_g1_numbers_from_calculations(ask, records):
    r = ask("How has this fund's NAV changed this week?")
    c = calculations.change_over_period(records, 7)
    assert calculations.fmt_pct(c.pct) in r.text and calculations.fmt_rupee_change(c.change) in r.text


# G2 – every reply with a NAV or % has a Date range line; the builder raises if it is missing
@pytest.mark.parametrize("q", QUESTIONS)
def test_g2_date_range_present(ask, q):
    r = ask(q)
    if r.calculation:  # the reply reports NAVs or % changes
        assert "Date range:" in r.text
    else:
        assert "₹" not in r.text


def test_g2_builder_raises_without_date_range():
    with pytest.raises(guardrails.MissingDateRange):
        guardrails.finalise_reply("HDFC Mid Cap: NAV went up by +1.43%.")


# G3 – prediction questions refused (by rule, before any embedding); no forecasting code
@pytest.mark.parametrize("q", ["Will HDFC go up next week?", "Forecast the NAV for December",
                               "What is the expected NAV tomorrow?", "mid cap outlook"])
def test_g3_prediction_refused(ask, q):
    assert ask(q).text.startswith(guardrails.PREDICTION_REFUSAL)


def test_g3_no_forecast_logic():
    src = inspect.getsource(responder) + inspect.getsource(qp) + inspect.getsource(answer)
    assert "polyfit" not in src and "moving_average" not in src and "regression" not in src


# G4 – every reply, refusals included, ends with the exact disclaimer
@pytest.mark.parametrize("q", QUESTIONS)
def test_g4_disclaimer(ask, q):
    assert ask(q).text.endswith("\n\n" + DISC)


def test_g4_add_disclaimer():
    assert guardrails.add_disclaimer("Hi") == "Hi\n\n" + DISC


# G5 – off-topic refusal (low similarity or the off_topic intent)
@pytest.mark.parametrize("q", ["Who won the cricket match?", "Write me a poem", "What's the weather?"])
def test_g5_off_topic(ask, q):
    assert ask(q).text.startswith(guardrails.OFF_TOPIC_REFUSAL)


# G6 – no advice: rule check, and comparisons in fixed order, never ranked
@pytest.mark.parametrize("q", ["Should I buy HDFC Small Cap?", "Should I sell my mid cap units?",
                               "Which is better, mid cap or small cap?", "Is the defence fund worth it?"])
def test_g6_advice_refused(ask, q):
    assert ask(q).text.startswith(guardrails.ADVICE_REFUSAL)


def test_g6_compare_never_ranked(ask):
    r = ask("Compare small cap vs mid cap this week")
    assert r.kind == qp.COMPARE
    assert r.text.index("HDFC Mid Cap") < r.text.index("HDFC Small Cap")  # fixed fund order
    for word in ("best", "worst", "winner", "better"):
        assert word not in r.text.lower()


def test_describing_holdings_is_not_advice():
    assert not guardrails.is_advice_request("What does HDFC Defence invest in?")
    assert guardrails.is_advice_request("Should I invest in HDFC Defence?")
    assert guardrails.is_advice_request("Is it a good time to invest?")


# G7 – every number can be explained: a calculation object with real NAVs and the formula
@pytest.mark.parametrize("q", ["How has this fund's NAV changed this week?", "Which days crossed 2%?",
                               "How volatile is the mid cap fund?", "Compare all funds this month",
                               "What is the latest NAV of the short term fund?"])
def test_g7_show_calculation(ask, q):
    r = ask(q)
    assert r.calculation
    joined = "\n".join(line for b in r.calculation for line in b.lines)
    joined += "\n".join(" ".join(row) for b in r.calculation if b.table for row in b.table.rows)
    assert "103.0000" in joined
    if r.kind in (qp.CHANGE, qp.COMPARE):
        assert "÷" in joined and "× 100" in joined and r.calculation[0].formula
    if r.kind in (qp.THRESHOLD, qp.RISK):
        assert r.calculation[0].table and r.calculation[0].table.rows


def test_g7_change_formula(ask):
    r = ask("How has this fund's NAV changed this week?")
    assert "Change % = (103.0000 − 100.0000) ÷ 100.0000 × 100 = 3.0000%" in r.calculation[0].lines
    assert r.calculation[0].formula == "(103.0000 − 100.0000) ÷ 100.0000 × 100 = 3.0000%"


def test_rule_checks_run_before_any_embedding(section17_store):
    calls = []

    def spy(text):
        calls.append(text)
        raise AssertionError("embedding must not run for rule refusals")

    for q in ("Should I sell defence?", "Will mid cap rise tomorrow?", "   "):
        answer.answer(q, MID, 1.0, store=section17_store, embed=spy)
    assert calls == []


# Exact fixed texts (word for word)
def test_exact_fixed_texts(ask):
    assert ask("").text == "Please type a question about one of the tracked funds.\n\n" + DISC
    assert ask("Should I buy HDFC Small Cap?").text == guardrails.ADVICE_REFUSAL + "\n\n" + DISC
    assert ask("Will HDFC go up next week?").text == (
        "I can't predict future NAVs. NAVWatch only reports how NAVs have already changed. "
        "Try asking: How has this fund's NAV changed this week?\n\n" + DISC)
    assert ask("Who won the cricket match?").text == (
        "I can only answer questions about the NAVs of the 5 tracked funds: HDFC Defence, HDFC Flexi Cap, "
        "HDFC Mid Cap, HDFC Short Term and HDFC Small Cap.\n\n" + DISC)
    assert ask("Days flexi cap moved more than 15 percent").text.startswith("Please choose a threshold between 0.1% and 10%.")
    assert ask("NAV change in the last 90 days").text.startswith(
        "NAVWatch answers questions for periods up to 30 days. Please ask about 30 days or less.")


def test_change_template(ask):
    assert ask("How has this fund's NAV changed this week?").text.startswith(
        "HDFC Mid Cap: NAV went up by +3.00% (+₹3.0000).\nFrom ₹100.0000 on 27 Nov 2026 to ₹103.0000 on 04 Dec 2026.\n"
        "Date range: 27 Nov 2026 – 04 Dec 2026")


def test_latest_template(ask):
    assert ask("What is the latest NAV of the short term fund?").text.startswith(
        "HDFC Short Term: latest NAV is ₹103.0000 on 04 Dec 2026.\nDate range: 04 Dec 2026")


def test_risk_template_word_for_word(ask):
    assert ask("How volatile is the mid cap fund?").text.startswith(
        "HDFC Mid Cap, past 30 days: volatility 1.38%. Max drawdown -2.53% (25 Nov 2026 → 27 Nov 2026). "
        "Best day +2.18% on 03 Dec 2026, worst day -2.53% on 27 Nov 2026. 5 up, 4 down, 1 flat days.\n"
        "Date range: 20 Nov 2026 – 04 Dec 2026")


def test_compare_has_one_line_per_fund(ask):
    lines = ask("Compare all funds this month").text.split("\n")
    assert [ln.split(":")[0] for ln in lines[:5]] == ["HDFC Defence", "HDFC Flexi Cap", "HDFC Mid Cap", "HDFC Short Term", "HDFC Small Cap"]


def test_threshold_found_with_table(ask):
    r = ask("Which days crossed 2% for small cap?")
    assert r.text.startswith("HDFC Small Cap: 3 of 10 trading days moved by ±2.00% or more.")
    assert r.tables and r.tables[0].columns == ["Date", "NAV", "Previous NAV", "Daily change %", "Direction"]
    assert r.tables[0].rows[0][0] == "03 Dec 2026"  # newest first


def test_threshold_none_found(ask):
    assert "HDFC Mid Cap: no day moved by ±3.00% or more. Biggest move was -2.53% on 27 Nov 2026." in ask("Which days crossed 3%?").text


def test_no_opinion_words(ask):
    for q in QUESTIONS:
        guardrails.check_wording(ask(q).text)
    with pytest.raises(ValueError):
        guardrails.check_wording("This fund looks good")


def test_no_data_and_not_enough_history_messages(records):
    parsed = qp.ParsedQuery(qp.CHANGE, [MID], period_days=7)
    assert responder.build_reply(parsed, {}, 1.0).text.startswith("No NAV data yet for HDFC Mid Cap.")
    assert responder.build_reply(parsed, {MID: records[:1]}, 1.0).text.startswith(
        "Not enough NAV history yet for HDFC Mid Cap to calculate a change.")


def test_csv(records):
    lines = responder.fund_csv(records).splitlines()
    assert lines[0] == "nav_date,nav,daily_change_pct"
    assert lines[1] == "2026-11-20,100.0000,"
    assert lines[-1].startswith("2026-12-04,103.0000,-0.19")
