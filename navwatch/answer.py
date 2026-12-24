"""Flow B – answering a question (v2 section 11): retrieval, selection, reply.

Steps, in this exact order; the first step that decides the reply ends the process:
  1. Empty check.
  2. Rule-based guardrails (prediction, advice words) – before any embedding.
  3. Intent: embed the question, top 5 in "intents", add up similarity per intent.
     Best single similarity < 0.45, or a prediction/advice/off_topic intent → refusal.
  4. Fund: alias words → "all funds" words → fund knowledge chunk (similarity ≥ 0.50) → UI fund.
  5. Period (regex), 6. Threshold (regex).
  7. Exact records via get_daily_records(); 8. calculations.py; 10. fixed templates.
  9. Knowledge intent: best of the top 3 knowledge chunks (≥ 0.40), with its source; no numbers.
"""

from __future__ import annotations

from collections import defaultdict
from decimal import Decimal
from typing import Callable

from . import config, guardrails, responder
from . import questions as qp
from .intents import REFUSAL_INTENTS
from .responder import Reply, TextBlock
from .vectordb import INTENTS, KNOWLEDGE, VectorStore, get_store

NO_EXPLANATION = "I don't have an explanation for that yet."
FUND_MARGIN = 0.05  # step 4(c): the matched fund must be this much closer than any other fund
INTENT_VOTE_WINDOW = 0.10  # step 3: only intent hits this close to the best one are added up
# Step 3 addition: a question that matches a knowledge paragraph this closely, and more closely than
# any intent example, is a knowledge question ("What is a business day?"). Ten examples cannot cover
# every term; the knowledge base itself can.
KNOWLEDGE_INTENT_SIMILARITY = 0.55

QueryEmbedder = Callable[[str], list[float]]


def _default_embed(text: str) -> list[float]:
    from .embedder import embed_query

    return embed_query(text)


def choose_intent(store: VectorStore, vector: list[float]) -> tuple[str, float]:
    """Top 5 intent examples; add up similarity per intent and choose the highest total.

    Only hits close to the best one (within INTENT_VOTE_WINDOW, and above the 0.45 floor) are added
    up, so near-ties are decided by the total while one clear match ("What is the weather today?",
    0.85) can't be outvoted by several distant, weak matches (four risk examples at 0.26–0.36)."""
    hits = store.search(INTENTS, vector, 5)
    if not hits:
        return qp.OFF_TOPIC, 0.0
    best = max(h.similarity for h in hits)
    if best < config.INTENT_MIN_SIMILARITY:
        return qp.OFF_TOPIC, best
    floor = max(config.INTENT_MIN_SIMILARITY, best - INTENT_VOTE_WINDOW)
    totals: dict[str, float] = defaultdict(float)
    for h in hits:
        if h.similarity >= floor:
            totals[h.metadata["intent"]] += h.similarity
    return max(totals, key=totals.get), best


def _closest_intent(store: VectorStore, vector: list[float]) -> str | None:
    hits = store.search(INTENTS, vector, 1)
    return hits[0].metadata["intent"] if hits else None


def choose_funds(store: VectorStore, question: str, vector: list[float], selected_code: int) -> tuple[list[int], bool]:
    """(funds, explicit): alias words, "all funds" words, a fund knowledge chunk, else the UI fund."""
    named = qp.find_alias_funds(question)
    if named:
        return named, True
    if qp.asks_for_all_funds(question):
        return list(config.SCHEME_CODES), True
    code = fund_from_knowledge(store, vector)
    if code is not None:
        return [code], True
    return [selected_code], False


def fund_from_knowledge(store: VectorStore, vector: list[float]) -> int | None:
    """Step 4(c): the fund whose knowledge chunk is closest, if similarity ≥ 0.50 AND it is clearly
    ahead (by FUND_MARGIN) of every other fund. A question that is equally close to several funds is
    generic ("How has this fund's NAV changed?") and keeps the fund selected in the UI."""
    best: dict[int, float] = {}
    for h in store.search(KNOWLEDGE, vector, 10, where={"scheme_code": {"$ne": 0}}):
        code = int(h.metadata["scheme_code"])
        best[code] = max(best.get(code, -1.0), h.similarity)
    if not best:
        return None
    ranked = sorted(best.items(), key=lambda kv: kv[1], reverse=True)
    top_code, top = ranked[0]
    runner_up = ranked[1][1] if len(ranked) > 1 else -1.0
    if top >= config.FUND_MIN_SIMILARITY and top - runner_up >= FUND_MARGIN:
        return top_code
    return None


def select(question: str, selected_code: int, store: VectorStore, embed: QueryEmbedder = _default_embed) -> qp.ParsedQuery:
    """Steps 1–6: decide what the question is about. Never produces a number."""
    if not (question or "").strip():
        return qp.ParsedQuery(qp.EMPTY, source="rule")
    if guardrails.is_prediction_request(question):
        return qp.ParsedQuery(qp.PREDICTION, source="rule")
    if guardrails.is_advice_request(question):
        return qp.ParsedQuery(qp.ADVICE, source="rule")

    vector = embed(question)                                # meaning, including the fund it names
    masked = embed(qp.mask_funds(question))                 # question type, fund names masked
    intent, best = choose_intent(store, masked)
    kb = store.search(KNOWLEDGE, vector, 1)
    if qp.asks_about_holdings(question):
        intent = qp.KNOWLEDGE
    elif qp.asks_to_compare_funds(question):
        intent = qp.COMPARE
    elif kb and kb[0].similarity >= KNOWLEDGE_INTENT_SIMILARITY and kb[0].similarity > best:
        intent, best = qp.KNOWLEDGE, kb[0].similarity
    elif (intent == qp.OFF_TOPIC and qp.is_definition_question(question) and kb
          and kb[0].similarity >= config.KNOWLEDGE_MIN_SIMILARITY and _closest_intent(store, masked) == qp.KNOWLEDGE):
        # "What is a growth option?": a definition question whose nearest examples are knowledge
        # questions, with a knowledge paragraph above the 0.40 knowledge threshold.
        intent, best = qp.KNOWLEDGE, kb[0].similarity
    if intent == qp.THRESHOLD and qp.asks_for_change_over_period(question):
        intent = qp.CHANGE
    ranking = qp.ranking_question(question)
    if ranking:
        intent = ranking
    if intent in REFUSAL_INTENTS:
        return qp.ParsedQuery(intent, similarity=best)

    if ranking:  # every fund (or the two or more named), never just the one selected in the UI
        named = qp.find_alias_funds(question)
        funds, explicit = (named if len(named) > 1 else list(config.SCHEME_CODES)), True
    else:
        funds, explicit = choose_funds(store, question, vector, selected_code)
    parsed = qp.ParsedQuery(intent, qp.in_fund_order(funds), fund_explicit=explicit, similarity=best,
                            ranking=bool(ranking))
    if intent == qp.COMPARE and len(parsed.scheme_codes) < 2:
        parsed.scheme_codes = list(config.SCHEME_CODES)
    if intent in (qp.CHANGE, qp.COMPARE):
        parsed.period_days = qp.find_period(question)
        if parsed.period_days > config.HISTORY_DAYS:
            return qp.ParsedQuery(qp.PERIOD_TOO_LONG, similarity=best)
    if intent == qp.RISK:
        parsed.period_days = config.HISTORY_DAYS
    if intent == qp.THRESHOLD:
        parsed.threshold = qp.find_threshold(question)
        if not qp.threshold_in_range(parsed.threshold):
            return qp.ParsedQuery(qp.BAD_THRESHOLD, similarity=best)
    return parsed


def knowledge_reply(store: VectorStore, question: str, parsed: qp.ParsedQuery, embed: QueryEmbedder) -> Reply:
    """Step 9: explanation text from the knowledge base (top 3, filtered to the fund if one was named)."""
    where = {"scheme_code": parsed.scheme_codes[0]} if parsed.fund_explicit and len(parsed.scheme_codes) == 1 else None
    hits = store.search(KNOWLEDGE, embed(question), 3, where=where)
    if not hits or hits[0].similarity < config.KNOWLEDGE_MIN_SIMILARITY:
        text = NO_EXPLANATION
    else:
        text = f"{hits[0].document}\n\nSource: {hits[0].metadata['source']}"
    code = parsed.scheme_codes[0] if where else None
    return Reply(guardrails.finalise_reply(text), qp.KNOWLEDGE, [code] if code else [], parser=parsed.source,
                 blocks=[TextBlock(code, text)])


def answer(question: str, selected_scheme_code: int = 118989, threshold: float | Decimal = config.DEFAULT_THRESHOLD,
           store: VectorStore | None = None, embed: QueryEmbedder = _default_embed) -> Reply:
    """Answer one question. Numbers come only from exact metadata reads and calculations.py."""
    store = store or get_store()
    parsed = select(question, selected_scheme_code, store, embed)
    if parsed.kind == qp.KNOWLEDGE:
        return knowledge_reply(store, question, parsed, embed)
    navs = {code: store.get_navs(code) for code in parsed.scheme_codes}   # step 7: exact reads only
    return responder.build_reply(parsed, navs, Decimal(str(threshold)))
