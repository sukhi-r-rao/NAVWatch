"""Question labels and the deterministic selection rules (v2 section 11, steps 4–6).

The parts of question understanding that are plain rules (fund aliases, "all funds", period and
threshold) live here; answer.py adds the embedding-based steps and runs everything in order.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation

from . import config
from .guardrails import contains_any, normalise, phrase_pattern

# Question types (intents that produce an answer) ...
CHANGE, LATEST, THRESHOLD, RISK, COMPARE, KNOWLEDGE = "change", "latest_nav", "threshold", "risk", "compare", "knowledge"
ANSWER_KINDS = {CHANGE, LATEST, THRESHOLD, RISK, COMPARE, KNOWLEDGE}
# ... and the outcomes that are refusals or fixed messages.
EMPTY, PREDICTION, ADVICE, OFF_TOPIC = "empty", "prediction", "advice", "off_topic"
PERIOD_TOO_LONG, BAD_THRESHOLD = "period_too_long", "bad_threshold"

DEFAULT_PERIOD = 7
ALL_FUND_WORDS = ["all funds", "all", "every fund", "each fund", "all five funds", "all 5 funds"]


@dataclass
class ParsedQuery:
    """Labels for a question: what kind it is, which funds, which period and threshold."""

    kind: str
    scheme_codes: list[int] = field(default_factory=list)
    period_days: int | None = None
    threshold: Decimal | None = None   # None = use the threshold sent by the UI
    source: str = "embedding"          # how the question type was chosen
    fund_explicit: bool = False        # fund named or found by similarity (not the UI default)
    similarity: float | None = None    # best intent similarity, for diagnostics
    ranking: bool = False              # "which fund ... most?": answered side by side, never ranked


# --------------------------------------------------------------------------- funds (step 4 a, b)


def find_alias_funds(text: str) -> list[int]:
    """Scheme codes whose aliases appear as whole words (case-insensitive), in fixed fund order."""
    t = normalise(text)
    return [f["scheme_code"] for f in config.FUNDS if any(phrase_pattern(a).search(t) for a in f["aliases"])]


def _fund_name_pattern() -> re.Pattern[str]:
    names = {f["short_name"].lower() for f in config.FUNDS}
    names |= {f"{f['short_name'].lower()} fund" for f in config.FUNDS}
    names |= {a.lower() for f in config.FUNDS for a in f["aliases"]}
    names |= {f"the {a.lower()} fund" for f in config.FUNDS for a in f["aliases"]}
    names |= {f"{a.lower()} fund" for f in config.FUNDS for a in f["aliases"]}
    names.add("hdfc")
    alternatives = "|".join(re.escape(n).replace(r"\ ", r"\s+") for n in sorted(names, key=len, reverse=True))
    return re.compile(rf"(?<![a-z0-9])(?:{alternatives})(?![a-z0-9])", re.IGNORECASE)


_FUND_NAMES = _fund_name_pattern()


def mask_funds(text: str) -> str:
    """Replace fund names and aliases with "it", for choosing the question TYPE.

    The type of a question ("How volatile is HDFC Defence?" → risk) must not depend on which fund
    it names; otherwise a fund name shared with an example of another type (knowledge: "What does
    HDFC Defence invest in?") decides the intent. "it" rather than "the fund": a repeated "the fund"
    made every short question look alike. The fund itself is chosen separately (step 4)."""
    masked = _FUND_NAMES.sub("it", text)
    masked = re.sub(r"\bthe\s+it\b", "it", masked, flags=re.IGNORECASE)
    return " ".join(masked.split())


def asks_for_all_funds(text: str) -> bool:
    return contains_any(text, ALL_FUND_WORDS)


_ABOUT_HOLDINGS = re.compile(
    r"\b(?:what|which)\b[^?]*\binvests?\s+in\b"      # what does X invest in / which fund invests in
    r"|\bwhat\s+(?:kind|type|sort)\s+of\s+fund\b")   # what kind of fund is X


def asks_about_holdings(text: str) -> bool:
    """"What does HDFC Defence invest in?" / "What kind of fund is the short term fund?":
    a request for the fund's description (a knowledge answer), never a NAV calculation."""
    return bool(_ABOUT_HOLDINGS.search(normalise(text)))


_DEFINITION = re.compile(
    r"^\s*(?:what\s+(?:is|are)\s+(?:an?\s+|the\s+)?[a-z]"   # what is a growth option / what are units
    r"|what\s+does\b[^?]*\bmean\b"                          # what does drawdown mean
    r"|explain\b|define\b|meaning\s+of\b)")


def is_definition_question(text: str) -> bool:
    """"What is a growth option?", "What does X mean?", "Explain Y", "Define Z"."""
    return bool(_DEFINITION.search(normalise(text)))


_COMPARE_FUNDS = re.compile(r"^(?:(?:please|can you|could you)\s+)*compare\b.*\bfunds\b")


def asks_to_compare_funds(text: str) -> bool:
    """"Compare the 5 HDFC mutual funds": a NAV comparison, even though the wording is also close to
    the funds' descriptions."""
    return bool(_COMPARE_FUNDS.search(normalise(text)))


_MOVED_OVER_PERIOD = re.compile(
    r"\b(?:over|in|for|during|last|past)\s+(?:the\s+)?(?:(?:last|past)\s+)?(?:\d+|two)\s+(?:days?|weeks?)\b")
_ASKS_FOR_DAYS = re.compile(
    r"\b(?:which|what|how\s+many|any)\s+(?:days?|dates?|times)\b"
    r"|\bdays?\s+(?:where|when|that|which|with|on\s+which)\b"
    r"|^(?:(?:show|list|give)\s+(?:me\s+)?)?(?:the\s+)?days\b"
    r"|\b(?:threshold|alert|cross(?:ed|es)?|more\s+than|at\s+least|above|big|large)\b")


def asks_for_change_over_period(text: str) -> bool:
    """"Mid cap change over 10 days": how much the NAV changed, not which days moved sharply.

    The wording is close to the threshold examples, so this is only used to correct a threshold
    choice: a movement word and a period, with no percentage and nothing asking for days."""
    t = normalise(text)
    return bool(_MOVED_OVER_PERIOD.search(t) and _MOVEMENT.search(t)
                and find_threshold(t) is None and not _ASKS_FOR_DAYS.search(t))


def in_fund_order(codes) -> list[int]:
    wanted = set(codes)
    return [c for c in config.SCHEME_CODES if c in wanted]


_WHICH_FUND = re.compile(r"\bwhich\s+(?:of\s+(?:the|these|my)\s+)?(?:hdfc\s+)?(?:funds?|one)\b")
_RISK_MEASURES = re.compile(r"\b(?:volatile|volatility|drawdown)\b")
_MOVEMENT = re.compile(
    r"\b(?:move[sd]?|change[sd]?|rose|rise[sn]?|gain(?:s|ed)?|fell|fall(?:s|en)?|drop(?:s|ped)?"
    r"|lost|lose[sr]?|gr[eo]wn?|went\s+(?:up|down)|returns?|perform(?:s|ed)?)\b")


def ranking_question(text: str) -> str | None:
    """"Which fund moved the most?" asks about every fund, not the one selected in the UI.

    Returns the question type to answer with, or None if this is not such a question. NAVWatch
    never ranks funds, so the caller shows all of them side by side in the fixed order."""
    t = normalise(text)
    if not _WHICH_FUND.search(t):
        return None
    about_risk = bool(_RISK_MEASURES.search(t))
    if not about_risk and not _MOVEMENT.search(t):
        return None
    if contains_any(t, ["will", "would", "could"]):
        return PREDICTION
    if contains_any(t, ["should"]):
        return ADVICE
    if about_risk:
        return RISK
    return THRESHOLD if find_threshold(t) is not None else COMPARE


# --------------------------------------------------------------------------- period (step 5)

_NUMBER_UNIT = re.compile(r"(?<![\d.])(\d+)\s*(days?|weeks?|months?|years?)(?![a-z])")
_UNIT_DAYS = {"day": 1, "week": 7, "month": 30, "year": 365}
ONE_DAY_WORDS = ["today", "daily", "yesterday", "last day", "1 day"]
FORTNIGHT_WORDS = ["fortnight", "2 weeks", "two weeks"]
WEEK_WORDS = ["this week", "last week", "past week", "weekly", "week"]
MONTH_WORDS = ["this month", "last month", "past month", "monthly", "month"]
LONG_WORDS = ["year", "years", "ytd", "quarter", "months"]


def find_period(text: str) -> int:
    """Period in calendar days: today → 1, week → 7, fortnight → 14, N days → N, month → 30,
    nothing → 7. May be over 30; the caller then refuses with PERIOD_TOO_LONG."""
    t = normalise(text)
    m = _NUMBER_UNIT.search(t)
    if m:
        return int(m.group(1)) * _UNIT_DAYS[m.group(2).rstrip("s")]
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


# --------------------------------------------------------------------------- threshold (step 6)

_PCT_NUMBER = re.compile(r"(?<![\d.])(\d+(?:\.\d+)?)\s*(?:%|percent(?![a-z])|per cent(?![a-z]))")


def find_threshold(text: str) -> Decimal | None:
    """A number followed by % or "percent", or None to use the UI's threshold."""
    m = _PCT_NUMBER.search(normalise(text))
    if not m:
        return None
    try:
        return Decimal(m.group(1))
    except InvalidOperation:  # pragma: no cover - the regex only matches digits
        return None


def threshold_in_range(value: Decimal | None) -> bool:
    return value is None or Decimal(str(config.THRESHOLD_MIN)) <= value <= Decimal(str(config.THRESHOLD_MAX))
