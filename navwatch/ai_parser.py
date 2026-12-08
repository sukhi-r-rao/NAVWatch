"""Optional AI question parser (section 10.5).

The model only classifies the question into labels (intent, funds, period, threshold).
It never sees NAV data, and its text is never shown to the user (G7). Every label is
validated in code; on any failure the caller falls back to the rule-based parser.
"""

from __future__ import annotations

import json
from decimal import Decimal, InvalidOperation
from typing import Callable

from . import config
from . import query_parser as qp

log = config.get_logger("navwatch.ai")

INTENTS = {"change", "threshold", "latest", "risk", "compare", "prediction", "advice", "off_topic"}


def build_system_prompt() -> str:
    """System prompt listing the funds, aliases, question types and output rules (no NAV data)."""
    funds = "\n".join(
        f"- {f['scheme_code']}: {f['short_name']} (aliases: {', '.join(f['aliases'])})" for f in config.FUNDS
    )
    return f"""You classify questions for NAVWatch, an app that reports past NAV changes of exactly 5 HDFC mutual funds.
You do not answer the question and you never produce NAV values or percentages of your own.

Funds (scheme code: short name):
{funds}
The word "HDFC" alone does not identify a fund. If no fund is named, return an empty scheme_codes list.
If the user means all funds, list all 5 codes.

Intents:
- change: how a fund's NAV changed over a period (also "returns", "performance", "did it tank").
- threshold: which days moved by at least some percentage, or alerts.
- latest: the latest/current NAV.
- risk: volatility, drawdown, best or worst day, how stable or risky it was in the past.
- compare: compare funds side by side.
- prediction: anything about the future.
- advice: buy, sell, hold, invest or "which is better".
- off_topic: anything else.

Fields:
- period_days: calendar days for change/compare (today/yesterday = 1, week = 7, fortnight = 14, month = 30); null if not mentioned. Only 1 to 30.
- threshold_pct: the percentage for threshold questions, else null.

The user may write in any language or style (for example Hinglish: "kal" = yesterday). Reply with JSON only."""


OUTPUT_SCHEMA = {
    "type": "object",
    "properties": {
        "intent": {"type": "string", "enum": sorted(INTENTS)},
        "scheme_codes": {"type": "array", "items": {"type": "integer"}},
        "period_days": {"anyOf": [{"type": "integer"}, {"type": "null"}]},
        "threshold_pct": {"anyOf": [{"type": "number"}, {"type": "null"}]},
    },
    "required": ["intent", "scheme_codes", "period_days", "threshold_pct"],
    "additionalProperties": False,
}


class InvalidAIOutput(ValueError):
    """The model's reply did not pass validation."""


def call_claude(question: str) -> str:
    """Send the question to Claude and return its raw JSON text (raises on any failure)."""
    import anthropic

    client = anthropic.Anthropic(timeout=config.AI_TIMEOUT_SECONDS, max_retries=0)
    # claude-haiku-5-5 rejects non-default temperature values, so determinism comes from
    # structured JSON output plus thinking off at low effort; code validates every label.
    response = client.messages.create(
        model=config.AI_MODEL,
        max_tokens=200,
        system=build_system_prompt(),
        thinking={"type": "disabled"},
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": OUTPUT_SCHEMA}},
        messages=[{"role": "user", "content": question}],
    )
    if response.stop_reason != "end_turn":
        raise InvalidAIOutput(f"stop_reason {response.stop_reason}")
    text = "".join(block.text for block in response.content if block.type == "text")
    if not text:
        raise InvalidAIOutput("empty reply")
    return text


def validate(raw: str) -> dict:
    """Parse and validate the model's JSON; raise InvalidAIOutput if anything is off."""
    try:
        data = json.loads(raw)
    except (TypeError, ValueError) as exc:
        raise InvalidAIOutput(f"not JSON: {exc}") from exc
    if not isinstance(data, dict):
        raise InvalidAIOutput("not a JSON object")
    intent = data.get("intent")
    if intent not in INTENTS:
        raise InvalidAIOutput(f"unknown intent {intent!r}")
    codes = data.get("scheme_codes", [])
    if not isinstance(codes, list) or any(type(c) is not int for c in codes):
        raise InvalidAIOutput("scheme_codes must be a list of integers")
    unknown = [c for c in codes if c not in config.FUNDS_BY_CODE]
    if unknown:
        raise InvalidAIOutput(f"unknown scheme code(s) {unknown}")
    period = data.get("period_days")
    if period is not None and (type(period) is not int or not 1 <= period <= config.HISTORY_DAYS):
        raise InvalidAIOutput(f"bad period_days {period!r}")
    thr = data.get("threshold_pct")
    if thr is not None:
        if isinstance(thr, bool) or not isinstance(thr, (int, float)):
            raise InvalidAIOutput(f"bad threshold_pct {thr!r}")
        try:
            thr_dec = Decimal(str(thr))
        except InvalidOperation as exc:
            raise InvalidAIOutput(f"bad threshold_pct {thr!r}") from exc
        if not qp.check_threshold_value(thr_dec):
            raise InvalidAIOutput(f"threshold_pct out of range {thr!r}")
        data["threshold_pct"] = thr_dec
    return data


def to_parsed(data: dict, selected_code: int) -> qp.ParsedQuery:
    """Turn validated labels into a ParsedQuery, applying the same rules as rule mode."""
    intent = data["intent"]
    if intent in ("prediction", "advice", "off_topic"):
        return qp.ParsedQuery(intent, source="ai")
    codes = data["scheme_codes"] or [selected_code]
    parsed = qp.ParsedQuery(intent, codes, data["period_days"], data["threshold_pct"], source="ai")
    if intent == "risk":
        parsed.period_days = config.HISTORY_DAYS
    return qp.finish(parsed)


def ai_parse(question: str, selected_code: int, ai_call: Callable[[str], str] | None = None) -> qp.ParsedQuery | None:
    """Classify with the AI model; return None (use rules) on failure, timeout or invalid output."""
    call = ai_call or call_claude
    try:
        raw = call(question)
        return to_parsed(validate(raw), selected_code)
    except Exception as exc:  # any failure: log and fall back, the user sees no error
        log.warning("AI parser fell back to rules: %s: %s", type(exc).__name__, exc)
        return None
