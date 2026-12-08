"""Section 10.5: AI parser with a fake model function (no real API calls)."""

import json
from decimal import Decimal

import pytest

from navwatch import ai_parser, config
from navwatch import query_parser as qp
from navwatch import responder

MID, SMALL, DEF = 118989, 130503, 151750


def fake(payload):
    calls = []

    def _call(question):
        calls.append(question)
        if isinstance(payload, Exception):
            raise payload
        return payload if isinstance(payload, str) else json.dumps(payload)

    _call.calls = calls
    return _call


def ai(question, payload, selected=MID):
    return qp.parse_question(question, selected, use_ai=True, ai_call=fake(payload))


def test_valid_json_is_used():
    p = ai("did small cap tank this week", {"intent": "change", "scheme_codes": [SMALL], "period_days": 7, "threshold_pct": None})
    assert (p.kind, p.scheme_codes, p.period_days, p.source) == (qp.CHANGE, [SMALL], 7, "ai")


def test_empty_codes_means_selected_fund():
    p = ai("kal kya hua?", {"intent": "change", "scheme_codes": [], "period_days": 1, "threshold_pct": None}, selected=DEF)
    assert p.scheme_codes == [DEF] and p.period_days == 1


def test_threshold_value_from_ai():
    p = ai("days above two percent", {"intent": "threshold", "scheme_codes": [MID], "period_days": None, "threshold_pct": 2})
    assert p.kind == qp.THRESHOLD and p.threshold == Decimal("2")


def test_invalid_json_falls_back():
    p = ai("How volatile is the mid cap fund?", "this is not json")
    assert p.source == "rules" and p.kind == qp.RISK


def test_unknown_scheme_code_falls_back():
    p = ai("How volatile is the mid cap fund?", {"intent": "risk", "scheme_codes": [999999], "period_days": None, "threshold_pct": None})
    assert p.source == "rules" and p.kind == qp.RISK and p.scheme_codes == [MID]


def test_timeout_falls_back():
    p = ai("Mid cap returns last 10 days", TimeoutError("timed out"))
    assert p.source == "rules" and p.kind == qp.CHANGE and p.period_days == 10


@pytest.mark.parametrize("bad", [
    {"intent": "buy_now", "scheme_codes": [], "period_days": None, "threshold_pct": None},
    {"intent": "change", "scheme_codes": [MID], "period_days": 90, "threshold_pct": None},
    {"intent": "threshold", "scheme_codes": [MID], "period_days": None, "threshold_pct": 50},
    {"intent": "change", "scheme_codes": ["118989"], "period_days": 7, "threshold_pct": None},
    [1, 2, 3],
])
def test_other_invalid_outputs_fall_back(bad):
    p = ai("How has this fund's NAV changed this week?", bad)
    assert p.source == "rules"


def test_prediction_refused_before_any_ai_call():
    call = fake({"intent": "change", "scheme_codes": [DEF], "period_days": 7, "threshold_pct": None})
    p = qp.parse_question("Will defence go up next week?", MID, use_ai=True, ai_call=call)
    assert p.kind == qp.PREDICTION and call.calls == []


def test_advice_refused_before_any_ai_call():
    call = fake({"intent": "change", "scheme_codes": [SMALL], "period_days": 7, "threshold_pct": None})
    p = qp.parse_question("Should I buy small cap?", MID, use_ai=True, ai_call=call)
    assert p.kind == qp.ADVICE and call.calls == []


def test_ai_off_topic_gives_refusal(all_navs):
    r = responder.answer_question("who won", MID, all_navs, use_ai=True,
                                  ai_call=fake({"intent": "off_topic", "scheme_codes": [], "period_days": None, "threshold_pct": None}))
    assert r.kind == qp.OFF_TOPIC and "I can only answer questions" in r.text


def test_ai_text_never_shown(all_navs):
    """G7: only labels are used; numbers come from calculations."""
    r = responder.answer_question("did small cap tank this week", MID, all_navs, use_ai=True,
                                  ai_call=fake({"intent": "change", "scheme_codes": [SMALL], "period_days": 7, "threshold_pct": None}))
    assert "HDFC Small Cap: NAV went up by +3.00% (+₹3.0000)." in r.text


def test_system_prompt_has_no_nav_data():
    prompt = ai_parser.build_system_prompt()
    for f in config.FUNDS:
        assert str(f["scheme_code"]) in prompt
    assert "₹" not in prompt


def test_ai_mode_needs_key(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assert config.ai_mode_active() is False
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    assert config.ai_mode_active() is True
