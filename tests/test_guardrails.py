"""Section 12: one test per guardrail (G1–G7) plus exact refusal texts."""

import inspect

import pytest

from navwatch import calculations, guardrails, responder
from navwatch import query_parser as qp

MID = 118989
DISC = "*Past performance doesn't guarantee future returns.*"

QUESTIONS = [
    "How has this fund's NAV changed this week?", "Mid cap returns last 10 days", "How did the defence fund do today?",
    "How have all funds moved this month?", "Which days crossed 2%?", "Show alerts",
    "Days flexi cap moved more than 15 percent", "What is the latest NAV of the short term fund?",
    "NAV change in the last 90 days", "Will HDFC go up next week?", "Forecast the NAV for December",
    "Should I buy HDFC Small Cap?", "Who won the cricket match?", "Write me a poem", "", "How volatile is the mid cap fund?",
    "Compare all funds this month", "Which days crossed 3%?",
]


def ask(q, navs):
    return responder.answer_question(q, MID, navs, 1.0, use_ai=False)


# G1 – every number comes from calculations.py (spot check vs. direct calculation)
def test_g1_numbers_from_calculations(all_navs, records):
    r = ask("How has this fund's NAV changed this week?", all_navs)
    c = calculations.change_over_period(records, 7)
    assert calculations.fmt_pct(c.pct) in r.text and calculations.fmt_rupee_change(c.change) in r.text


# G2 – every reply with a NAV or % has a Date range line; builder raises if missing
@pytest.mark.parametrize("q", QUESTIONS)
def test_g2_date_range_present(q, all_navs):
    r = ask(q, all_navs)
    if r.calculation:  # reply reports NAVs or % changes
        assert "Date range:" in r.text
    else:
        assert "₹" not in r.text


def test_g2_builder_raises_without_date_range():
    with pytest.raises(guardrails.MissingDateRange):
        guardrails.finalise_reply("HDFC Mid Cap: NAV went up by +1.43%.")


# G3 – prediction questions refused; no forecasting code
@pytest.mark.parametrize("q", ["Will HDFC go up next week?", "Forecast the NAV for December",
                               "What is the expected NAV tomorrow?", "mid cap outlook"])
def test_g3_prediction_refused(q, all_navs):
    r = ask(q, all_navs)
    assert r.text.startswith(guardrails.PREDICTION_REFUSAL)


def test_g3_no_forecast_logic():
    src = inspect.getsource(responder) + inspect.getsource(qp)
    assert "polyfit" not in src and "moving_average" not in src and "regression" not in src


# G4 – every reply ends with the exact disclaimer
@pytest.mark.parametrize("q", QUESTIONS)
def test_g4_disclaimer(q, all_navs):
    text = ask(q, all_navs).text
    assert text.endswith("\n\n" + DISC)


def test_g4_add_disclaimer():
    assert guardrails.add_disclaimer("Hi") == "Hi\n\n" + DISC


# G5 – off-topic refusal
@pytest.mark.parametrize("q", ["Who won the cricket match?", "Write me a poem", "What's the weather?"])
def test_g5_off_topic(q, all_navs):
    assert ask(q, all_navs).text.startswith(guardrails.OFF_TOPIC_REFUSAL)


# G6 – every reply with numbers has a calculation panel with real NAVs and formula
@pytest.mark.parametrize("q", ["How has this fund's NAV changed this week?", "Which days crossed 2%?",
                               "How volatile is the mid cap fund?", "Compare all funds this month",
                               "What is the latest NAV of the short term fund?"])
def test_g6_show_calculation(q, all_navs):
    r = ask(q, all_navs)
    assert r.calculation
    joined = "\n".join(line for b in r.calculation for line in b.lines)
    joined += "\n".join(" ".join(row) for b in r.calculation if b.table for row in b.table.rows)
    assert "103.0000" in joined
    if r.kind in (qp.CHANGE, qp.COMPARE):
        assert "÷" in joined and "× 100" in joined
    if r.kind in (qp.THRESHOLD, qp.RISK):
        assert r.calculation[0].table and r.calculation[0].table.rows


def test_g6_change_formula(all_navs):
    r = ask("How has this fund's NAV changed this week?", all_navs)
    lines = r.calculation[0].lines
    assert "Change % = (103.0000 − 100.0000) ÷ 100.0000 × 100 = 3.0000%" in lines


# G7 – AI never touches numbers: prediction/advice checks happen before any AI call
def test_g7_checks_before_ai():
    called = []
    qp.parse_question("Should I sell defence?", MID, use_ai=True, ai_call=lambda q: called.append(q) or "{}")
    assert called == []


# Exact texts
def test_exact_refusal_texts(all_navs):
    assert ask("", all_navs).text == "Please type a question about one of the tracked funds.\n\n" + DISC
    assert ask("Should I buy HDFC Small Cap?", all_navs).text.startswith(
        "I can't give buy, sell or investment advice. I can show how a fund's NAV has changed over the last 30 days.")
    assert ask("Days flexi cap moved more than 15 percent", all_navs).text.startswith(
        "Please choose a threshold between 0.1% and 10%.")
    assert ask("NAV change in the last 90 days", all_navs).text.startswith(
        "NAVWatch answers questions for periods up to 30 days. Please ask about 30 days or less.")


def test_no_opinion_words(all_navs):
    for q in QUESTIONS:
        guardrails.check_wording(ask(q, all_navs).text)
    with pytest.raises(ValueError):
        guardrails.check_wording("This fund looks good")


def test_compare_never_ranked(all_navs):
    r = ask("Compare small cap vs mid cap this week", all_navs)
    assert r.text.index("HDFC Mid Cap") < r.text.index("HDFC Small Cap")  # section 4 order
    for word in ("best", "worst", "winner", "better"):
        assert word not in r.text.lower()


def test_example_conversation_threshold(records):
    navs = {130503: records}
    r = responder.answer_question("Which days crossed 2% for small cap?", MID, navs, 1.0, use_ai=False)
    assert r.text.startswith("HDFC Small Cap: 3 of 10 trading days moved by ±2.00% or more.")
    assert r.tables and r.tables[0].columns == ["Date", "NAV", "Previous NAV", "Daily change %", "Direction"]
    assert r.tables[0].rows[0][0] == "03 Dec 2026"  # newest first


def test_threshold_none_found(all_navs):
    r = ask("Which days crossed 3%?", all_navs)
    assert "HDFC Mid Cap: no day moved by ±3.00% or more. Biggest move was -2.53% on 27 Nov 2026." in r.text


def test_empty_state_message():
    r = responder.answer_question("How has this fund's NAV changed this week?", MID, {}, 1.0, use_ai=False)
    assert r.text.startswith('No NAV data yet for HDFC Mid Cap. Check your internet connection and click "Fetch latest NAV now".')


def test_not_enough_history(records):
    r = responder.answer_question("How has this fund's NAV changed this week?", MID, {MID: records[:1]}, 1.0, use_ai=False)
    assert r.text.startswith("Not enough NAV history yet for HDFC Mid Cap to calculate a change.")


def test_csv(records):
    text = responder.fund_csv(records)
    lines = text.splitlines()
    assert lines[0] == "nav_date,nav,daily_change_pct"
    assert lines[1] == "2026-11-20,100.0000,"
    assert lines[-1].startswith("2026-12-04,103.0000,-0.19")
