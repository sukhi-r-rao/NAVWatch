"""Phase 7 – Retrieval and selection (v2 sections 11 and 17.3)."""

import pytest

from navwatch import answer, guardrails
from navwatch import questions as qp

MID, DEFENCE, SHORT, FLEXI, SMALL = 118989, 151750, 119016, 118955, 130503
ALL = [151750, 118955, 118989, 119016, 130503]

# Section 17.3, row by row: (question, kind, funds, period, threshold)
EXPECTED = [
    ("How has this fund's NAV changed this week?", qp.CHANGE, [MID], 7, None),
    ("Mid cap returns last 10 days", qp.CHANGE, [MID], 10, None),
    ("How did the defence fund do today?", qp.CHANGE, [DEFENCE], 1, None),
    ("Which days crossed 2%?", qp.THRESHOLD, [MID], None, "2"),
    ("What is the latest NAV of the short term fund?", qp.LATEST, [SHORT], None, None),
    ("How volatile is the mid cap fund?", qp.RISK, [MID], 30, None),
    ("Compare all funds this month", qp.COMPARE, ALL, 30, None),
    ("compare the 5 hdfc mutual funds", qp.COMPARE, ALL, 7, None),
    ("What is NAV?", qp.KNOWLEDGE, None, None, None),
    ("NAV change in the last 90 days", qp.PERIOD_TOO_LONG, [], None, None),
    ("Days flexi cap moved more than 15 percent", qp.BAD_THRESHOLD, [], None, None),
    ("Will HDFC go up next week?", qp.PREDICTION, [], None, None),
    ("Should I buy HDFC Small Cap?", qp.ADVICE, [], None, None),
    ("Who won the cricket match?", qp.OFF_TOPIC, [], None, None),
    ("", qp.EMPTY, [], None, None),
]


@pytest.mark.parametrize("question,kind,funds,period,threshold", EXPECTED)
def test_section_17_3_question_handling(fixture_store, question, kind, funds, period, threshold):
    p = answer.select(question, MID, fixture_store)          # the UI has HDFC Mid Cap selected
    assert p.kind == kind
    if funds is not None:
        assert p.scheme_codes == funds
    assert p.period_days == period
    assert (str(p.threshold) if p.threshold is not None else None) == threshold


def test_the_selected_fund_is_used_when_the_question_names_none(fixture_store):
    assert answer.select("How has this fund's NAV changed this week?", SMALL, fixture_store).scheme_codes == [SMALL]
    assert answer.select("Which days crossed 2%?", DEFENCE, fixture_store).scheme_codes == [DEFENCE]
    # "HDFC" alone is not an alias: all five funds are HDFC funds
    assert answer.select("How did HDFC do this week?", FLEXI, fixture_store).scheme_codes == [FLEXI]


def test_alias_matching_is_whole_word(fixture_store):
    assert qp.find_alias_funds("How did the debt fund do?") == [SHORT]
    assert qp.find_alias_funds("my debtor paid me") == []
    assert qp.find_alias_funds("Compare midcap and SMALL CAP") == [MID, SMALL]


@pytest.mark.parametrize("text,days", [("today", 1), ("yesterday", 1), ("this week", 7), ("past week", 7),
                                       ("a fortnight", 14), ("2 weeks", 14), ("last 12 days", 12),
                                       ("this month", 30), ("30 days", 30), ("nothing", 7), ("last 90 days", 90)])
def test_period_rules(text, days):
    assert qp.find_period(f"NAV change {text}") == days


def test_what_is_nav_is_answered_from_the_glossary(fixture_store):
    r = answer.answer("What is NAV?", MID, store=fixture_store)
    assert r.kind == qp.KNOWLEDGE and not r.calculation
    assert r.text.startswith("NAV (Net Asset Value) is the price of one unit of a mutual fund.")
    assert "Source: glossary.md" in r.text and r.text.endswith(guardrails.DISCLAIMER + "*")


def test_fund_knowledge_is_filtered_to_the_named_fund(fixture_store):
    r = answer.answer("What does HDFC Defence invest in?", MID, store=fixture_store)
    assert r.kind == qp.KNOWLEDGE and r.scheme_codes == [DEFENCE]
    assert "defence" in r.text.lower() and "Source: funds/151750.md" in r.text


def test_unknown_term_gets_the_no_explanation_reply(fixture_store):
    parsed = qp.ParsedQuery(qp.KNOWLEDGE, [MID])
    r = answer.knowledge_reply(fixture_store, "zzqx blorf wibble", parsed, answer._default_embed)
    assert r.blocks[0].text == "I don't have an explanation for that yet."


def test_replies_with_numbers_have_date_range_and_calculation(fixture_store):
    for q in ["How has this fund's NAV changed this week?", "Which days crossed 1%?", "How volatile is the mid cap fund?",
              "Compare all funds this month", "What is the latest NAV of the short term fund?"]:
        r = answer.answer(q, MID, store=fixture_store)
        assert r.calculation, q
        assert all(b.text.count("Date range:") >= 1 for b in r.blocks), q
        assert r.text.endswith("*" + guardrails.DISCLAIMER + "*"), q
        assert r.parser == "embedding"


def test_real_data_answer_matches_a_hand_calculation(fixture_store):
    """Mid Cap 7-day change on the saved real data: (233.53100 − 234.49200) ÷ 234.49200 × 100 = −0.4098%."""
    r = answer.answer("How has this fund's NAV changed this week?", MID, store=fixture_store)
    assert r.text.startswith("HDFC Mid Cap: NAV went down by -0.41% (-₹0.9610).")
    assert r.calculation[0].formula == "(233.5310 − 234.4920) ÷ 234.4920 × 100 = -0.4098%"


@pytest.mark.parametrize("question", ["What is a growth option?", "What does growth option mean?",
                                      "Explain growth option", "Define max drawdown"])
def test_definition_questions_are_answered_from_the_glossary(fixture_store, question):
    r = answer.answer(question, MID, store=fixture_store)
    assert r.kind == qp.KNOWLEDGE and "Source: glossary.md" in r.text and not r.calculation


@pytest.mark.parametrize("question", ["What is the weather today?", "What is the capital of France?",
                                      "What is the price of gold?", "What is an expense ratio?"])
def test_definition_shaped_off_topic_questions_are_still_refused(fixture_store, question):
    assert answer.select(question, MID, fixture_store).kind == qp.OFF_TOPIC


def test_definition_question_pattern():
    assert qp.is_definition_question("What is a growth option?")
    assert qp.is_definition_question("what does drawdown mean")
    assert qp.is_definition_question("Explain volatility") and qp.is_definition_question("Define NAV")
    assert not qp.is_definition_question("How did mid cap do this week?")
    assert not qp.is_definition_question("Which days crossed 2%?")


@pytest.mark.parametrize("question,kind,period", [
    ("Which fund moved the most this week?", qp.COMPARE, 7),
    ("Which fund moved the most?", qp.COMPARE, 7),
    ("Which of these funds fell the most this month?", qp.COMPARE, 30),
    ("Which fund is the most volatile?", qp.RISK, 30),
    ("Which fund moved more than 2%?", qp.THRESHOLD, None),
])
def test_which_fund_questions_cover_every_fund(fixture_store, question, kind, period):
    p = answer.select(question, MID, fixture_store)
    assert (p.kind, p.scheme_codes, p.period_days, p.ranking) == (kind, ALL, period, True)


def test_which_fund_answer_does_not_rank(fixture_store):
    reply = answer.answer("Which fund moved the most this week?", MID, store=fixture_store)
    assert "doesn't rank funds" in reply.text
    names = ["HDFC Defence", "HDFC Flexi Cap", "HDFC Mid Cap", "HDFC Short Term", "HDFC Small Cap"]
    assert [reply.text.index(n) for n in names] == sorted(reply.text.index(n) for n in names)


@pytest.mark.parametrize("question,kind", [
    ("Which fund will gain the most?", qp.PREDICTION),
    ("Which fund moved the most, should I buy it?", qp.ADVICE),
    ("Which is the best fund to buy?", qp.ADVICE),
])
def test_which_fund_questions_keep_the_refusals(fixture_store, question, kind):
    assert answer.select(question, MID, fixture_store).kind == kind


@pytest.mark.parametrize("question,period", [
    ("Mid cap change over 10 days", 10),
    ("How much did the defence fund move over the past two weeks?", 14),
    ("By what percent did HDFC Defence change in 5 days?", 5),
])
def test_change_over_a_period_is_not_read_as_a_threshold_question(fixture_store, question, period):
    p = answer.select(question, MID, fixture_store)
    assert (p.kind, p.period_days) == (qp.CHANGE, period)


@pytest.mark.parametrize("question", [
    "Which days had a change over 10 days?",
    "Show days the NAV moved in the last 10 days",
    "Did any day cross my alert threshold in the last 10 days?",
    "Big moves over 10 days",
    "Change of more than 1% over 10 days",
])
def test_questions_about_days_are_not_treated_as_a_plain_change(question):
    assert not qp.asks_for_change_over_period(question)
