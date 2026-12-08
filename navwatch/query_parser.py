"""Rule-based question parser (section 10): decides fund(s), question type and period only.

It never calculates a number; calculations.py does that from the labels returned here.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Callable

from . import config
from .guardrails import contains_any, is_advice_request, is_prediction_request, normalise, phrase_pattern

# Kinds of parsed question.
EMPTY, PREDICTION, ADVICE, OFF_TOPIC = "empty", "prediction", "advice", "off_topic"
PERIOD_TOO_LONG, BAD_THRESHOLD = "period_too_long", "bad_threshold"
CHANGE, LATEST, RISK, COMPARE, THRESHOLD = "change", "latest", "risk", "compare", "threshold"
ANSWER_KINDS = {CHANGE, LATEST, RISK, COMPARE, THRESHOLD}

DEFAULT_PERIOD = 7
ALL_FUND_WORDS = ["all funds", "all", "every fund", "each fund"]
RELEVANCE_WORDS = ["nav", "navs", "fund", "funds", "scheme", "price", "value", "it"]

THRESHOLD_WORDS_WITH_NUMBER = ["cross", "crossed", "threshold", "alert", "more than", "above", "over", "moved", "move", "by"]
THRESHOLD_WORDS_ALONE = ["alert", "alerts", "threshold"]
RISK_WORDS = ["volatile", "volatility", "risk", "risky", "drawdown", "biggest fall", "best day", "worst day", "swing", "stable"]
COMPARE_WORDS = ["compare", "comparison", "versus", "vs", "side by side", "all funds together"]
CHANGE_WORDS = ["change", "changed", "moved", "move", "gain", "gained", "rise", "rose", "fall", "fell", "drop",
                "dropped", "up", "down", "return", "returns", "performance", "performed", "how has", "how did"]
LATEST_WORDS = ["latest nav", "current nav", "today's nav", "nav today", "nav now", "what is the nav"]
TYPE_WORDS = THRESHOLD_WORDS_ALONE + RISK_WORDS + COMPARE_WORDS + CHANGE_WORDS + LATEST_WORDS

ONE_DAY_WORDS = ["today", "daily", "yesterday", "last day"]
FORTNIGHT_WORDS = ["fortnight"]
WEEK_WORDS = ["this week", "past week", "last week", "weekly", "week"]
MONTH_WORDS = ["this month", "past month", "last month", "monthly", "month"]
LONG_WORDS = ["year", "this year", "years", "ytd", "quarter", "months"]

_PCT_NUMBER = re.compile(r"(\d+(?:\.\d+)?)\s*(?:%|percent(?![a-z])|per cent(?![a-z]))")
_PERIOD_NUMBER = re.compile(r"(?<![\d.])(\d+)\s*(days?|weeks?|months?|years?)(?![a-z])")
_UNIT_DAYS = {"day": 1, "week": 7, "month": 30, "year": 365}


@dataclass
class ParsedQuery:
    """Labels extracted from a question: kind, fund codes, period and threshold."""

    kind: str
    scheme_codes: list[int] = field(default_factory=list)
    period_days: int | None = None
    threshold: Decimal | None = None  # None with kind=threshold means "use the sidebar value"
    source: str = "rules"  # 'rules' or 'ai'
    note: str | None = None


def pre_checks(question: str) -> ParsedQuery | None:
    """Steps 1–3 of 10.1 (empty, prediction, advice); always run before any AI call."""
    if not (question or "").strip():
        return ParsedQuery(EMPTY)
    if is_prediction_request(question):
        return ParsedQuery(PREDICTION)
    if is_advice_request(question):
        return ParsedQuery(ADVICE)
    return None


def find_alias_funds(text: str) -> list[int]:
    """Scheme codes whose aliases appear as whole words, in section 4 order."""
    t = normalise(text)
    return [f["scheme_code"] for f in config.FUNDS if any(phrase_pattern(a).search(t) for a in f["aliases"])]


def is_relevant(text: str) -> bool:
    """Step 4: the question mentions NAV/fund words, a fund alias or a question-type keyword."""
    return (contains_any(text, RELEVANCE_WORDS + TYPE_WORDS) or bool(find_alias_funds(text))
            or find_threshold(text)[0])


def find_funds(text: str, selected_code: int) -> list[int]:
    """Step 5: all funds, the named funds, or the fund selected in the UI."""
    if contains_any(text, ALL_FUND_WORDS):
        return list(config.SCHEME_CODES)
    named = find_alias_funds(text)
    return named or [selected_code]


def find_threshold(text: str) -> tuple[bool, Decimal | None]:
    """(is_threshold_question, number or None for the sidebar value)."""
    t = normalise(text)
    m = _PCT_NUMBER.search(t)
    if m and contains_any(t, THRESHOLD_WORDS_WITH_NUMBER):
        try:
            return True, Decimal(m.group(1))
        except InvalidOperation:  # pragma: no cover - regex only yields digits
            return False, None
    if contains_any(t, THRESHOLD_WORDS_ALONE):
        return True, None
    return False, None


def find_type(text: str) -> str | None:
    """Step 6: Threshold → Risk → Compare → Change → Latest; None if nothing matches."""
    if find_threshold(text)[0]:
        return THRESHOLD
    if contains_any(text, RISK_WORDS):
        return RISK
    if contains_any(text, COMPARE_WORDS):
        return COMPARE
    if contains_any(text, CHANGE_WORDS):
        return CHANGE
    if contains_any(text, LATEST_WORDS):
        return LATEST
    return None


def find_period(text: str) -> int:
    """Step 7: period in calendar days from the 9.2 table (may exceed 30; caller refuses)."""
    t = normalise(text)
    m = _PERIOD_NUMBER.search(t)
    if m:
        unit = m.group(2).rstrip("s")
        return int(m.group(1)) * _UNIT_DAYS[unit]
    if contains_any(t, ONE_DAY_WORDS):
        return 1
    if contains_any(t, FORTNIGHT_WORDS):
        return 14
    if contains_any(t, LONG_WORDS):
        return 365
    if contains_any(t, MONTH_WORDS):
        return 30
    if contains_any(t, WEEK_WORDS):
        return 7
    return DEFAULT_PERIOD


def check_threshold_value(value: Decimal | None) -> bool:
    """True if a threshold is absent (sidebar) or within 0.1–10."""
    return value is None or Decimal(str(config.THRESHOLD_MIN)) <= value <= Decimal(str(config.THRESHOLD_MAX))


def finish(parsed: ParsedQuery) -> ParsedQuery:
    """Apply the shared post-rules: compare needs 2+ funds, period/threshold limits."""
    if parsed.kind == COMPARE and len(parsed.scheme_codes) < 2:
        parsed.scheme_codes = list(config.SCHEME_CODES)
    if parsed.kind in (CHANGE, COMPARE):
        if parsed.period_days is None:
            parsed.period_days = DEFAULT_PERIOD
        if parsed.period_days > config.HISTORY_DAYS:
            return ParsedQuery(PERIOD_TOO_LONG, source=parsed.source)
    if parsed.kind == RISK:
        parsed.period_days = config.HISTORY_DAYS
    if parsed.kind == THRESHOLD and not check_threshold_value(parsed.threshold):
        return ParsedQuery(BAD_THRESHOLD, source=parsed.source)
    # keep fund order fixed (section 4) and unique
    parsed.scheme_codes = [c for c in config.SCHEME_CODES if c in set(parsed.scheme_codes)]
    return parsed


def rule_parse(question: str, selected_code: int) -> ParsedQuery:
    """Full rule-based parse in the exact order of section 10.1."""
    early = pre_checks(question)
    if early:
        return early
    if not is_relevant(question):
        return ParsedQuery(OFF_TOPIC)
    funds = find_funds(question, selected_code)
    kind = find_type(question)
    if kind is None:
        return ParsedQuery(OFF_TOPIC)
    parsed = ParsedQuery(kind, funds)
    if kind == THRESHOLD:
        parsed.threshold = find_threshold(question)[1]
    if kind in (CHANGE, COMPARE):
        parsed.period_days = find_period(question)
    return finish(parsed)


def parse_question(question: str, selected_code: int, use_ai: bool | None = None,
                   ai_call: Callable[[str], str] | None = None) -> ParsedQuery:
    """Parse a question: rule pre-checks first, then the AI parser if enabled, else rules."""
    early = pre_checks(question)
    if early:
        return early
    if use_ai is None:
        use_ai = config.ai_mode_active()
    if use_ai:
        from .ai_parser import ai_parse

        parsed = ai_parse(question, selected_code, ai_call=ai_call)
        if parsed is not None:
            return parsed
    return rule_parse(question, selected_code)
