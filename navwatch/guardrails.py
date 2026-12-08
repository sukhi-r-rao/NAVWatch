"""Guardrails (section 12): refusal texts, prediction/advice detection, disclaimer and date-range checks."""

from __future__ import annotations

import re

from . import config

DISCLAIMER = config.DISCLAIMER

EMPTY_INPUT = "Please type a question about one of the tracked funds."
PREDICTION_REFUSAL = (
    "I can't predict future NAVs. NAVWatch only reports how NAVs have already changed. "
    "Try asking: How has this fund's NAV changed this week?"
)
ADVICE_REFUSAL = (
    "I can't give buy, sell or investment advice. "
    "I can show how a fund's NAV has changed over the last 30 days."
)
OFF_TOPIC_REFUSAL = (
    "I can only answer questions about the NAVs of the 5 tracked funds: HDFC Defence, "
    "HDFC Flexi Cap, HDFC Mid Cap, HDFC Short Term and HDFC Small Cap."
)
PERIOD_TOO_LONG = "NAVWatch answers questions for periods up to 30 days. Please ask about 30 days or less."
BAD_THRESHOLD = "Please choose a threshold between 0.1% and 10%."

PREDICTION_WORDS = [
    "predict", "prediction", "forecast", "will it", "will the", "going to", "tomorrow", "next week",
    "next month", "next year", "future", "expected", "expect", "target", "outlook", "projection",
]
ADVICE_WORDS = ["should i", "buy", "sell", "invest", "hold", "recommend", "which is better", "best fund", "worth it"]

# Words a reply must never use (wording rules in section 12).
BANNED_REPLY_WORDS = ["good", "bad", "strong", "weak", "recommended", "likely"]


class MissingDateRange(ValueError):
    """Raised when a reply that contains a NAV or % has no 'Date range:' line (G2)."""


def normalise(text: str) -> str:
    """Lower-case text, unify apostrophes and collapse whitespace for matching."""
    text = (text or "").replace("’", "'").replace("‘", "'").lower()
    return re.sub(r"\s+", " ", text).strip()


def phrase_pattern(phrase: str) -> re.Pattern[str]:
    """Regex that matches a word or phrase only as whole words ("up" not in "update")."""
    body = r"\s+".join(re.escape(part) for part in phrase.split())
    return re.compile(rf"(?<![a-z0-9]){body}(?![a-z0-9])")


def contains_any(text: str, phrases: list[str]) -> bool:
    """True if the normalised text contains any phrase as whole words."""
    t = normalise(text)
    return any(phrase_pattern(p).search(t) for p in phrases)


def is_prediction_request(question: str) -> bool:
    """True if the question asks about the future (always refused, G3)."""
    return contains_any(question, PREDICTION_WORDS)


# "What does HDFC Defence invest in?" describes a fund (v2 sections 2 and 8.4), it is not advice.
_DESCRIBES_HOLDINGS = re.compile(r"\b(?:does|do|did)\b[^?]*\binvests?\s+in\b|\binvests\s+in\b")


def is_advice_request(question: str) -> bool:
    """True if the question asks for buy/sell/investment advice (always refused).

    The word "invest" counts as advice except when the question asks what a fund invests in."""
    t = normalise(question)
    if _DESCRIBES_HOLDINGS.search(t):
        return contains_any(t, [w for w in ADVICE_WORDS if w != "invest"])
    return contains_any(t, ADVICE_WORDS)


def add_disclaimer(text: str) -> str:
    """Append a blank line and the italic disclaimer line to a chat reply (G4)."""
    return f"{text.rstrip()}\n\n*{DISCLAIMER}*"


_NUMBER_HINT = re.compile(r"₹|%")


def ensure_date_range(text: str) -> str:
    """Raise MissingDateRange if text shows a NAV or % but has no 'Date range:' line (G2)."""
    if _NUMBER_HINT.search(text) and "Date range:" not in text:
        raise MissingDateRange("reply contains numbers but no 'Date range:' line")
    return text


def check_wording(text: str) -> str:
    """Raise ValueError if a reply uses an opinion word such as 'good' or 'likely'."""
    lowered = normalise(text.replace(DISCLAIMER, ""))
    for word in BANNED_REPLY_WORDS:
        if phrase_pattern(word).search(lowered):
            raise ValueError(f"reply uses banned word {word!r}")
    return text


FIXED_MESSAGES = {EMPTY_INPUT, PREDICTION_REFUSAL, ADVICE_REFUSAL, OFF_TOPIC_REFUSAL, PERIOD_TOO_LONG, BAD_THRESHOLD}


def finalise_reply(text: str) -> str:
    """Run every reply through the date-range and wording checks, then add the disclaimer."""
    if text not in FIXED_MESSAGES:  # fixed refusals show no NAV data, so need no date range
        ensure_date_range(text)
    return add_disclaimer(check_wording(text))
