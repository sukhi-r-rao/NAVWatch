"""Phase 3 – Chunking (v2 section 8)."""

from datetime import date
from decimal import Decimal

from navwatch import chunker, cleaner, config
from navwatch.intents import INTENT_EXAMPLES
from tests.conftest import make_records

RAW = [{"date": "03-12-2026", "nav": "231.17500"}, {"date": "04-12-2026", "nav": "231.59500"}]


def mid_cap_records():
    return cleaner.clean(RAW, 118989, today=date(2026, 12, 4))


def test_daily_chunk_id_text_and_exact_nav():
    anchor, rec = mid_cap_records()
    c = chunker.daily_chunk(rec, fetched_at="2026-12-04T23:31:00+05:30")
    assert c.id == "118989_20261204"
    assert c.metadata["nav"] == "231.59500"                       # exact string, not rounded
    assert c.metadata["date_int"] == 20261204 and c.metadata["date_iso"] == "2026-12-04"
    assert c.metadata["prev_date_iso"] == "2026-12-03" and c.metadata["is_anchor"] is False
    assert Decimal(c.metadata["daily_change_pct"]) == calc_pct("231.59500", "231.17500")
    assert c.text == "HDFC Mid Cap (118989) NAV on 04 Dec 2026 was ₹231.5950, +0.18% from the previous NAV on 03 Dec 2026."


def calc_pct(new, old):
    return (Decimal(new) - Decimal(old)) / Decimal(old) * 100


def test_first_record_chunk_omits_the_change_part():
    first = chunker.daily_chunk(mid_cap_records()[0])
    assert first.text == "HDFC Mid Cap (118989) NAV on 03 Dec 2026 was ₹231.1750."
    assert first.metadata["daily_change_pct"] == "" and first.metadata["prev_date_iso"] == ""


def test_negative_change_uses_the_real_minus_sign():
    recs = cleaner.clean([{"date": "03-12-2026", "nav": "103.2"}, {"date": "04-12-2026", "nav": "103.0"}], 118989, date(2026, 12, 4))
    assert "−0.19% from the previous NAV" in chunker.daily_chunk(recs[1]).text


def test_weekly_chunks_group_monday_to_sunday():
    weeks = chunker.weekly_chunks(118989, make_records())  # section 17 data: 20 Nov – 04 Dec 2026
    assert [w.id for w in weeks] == ["118989_W202647", "118989_W202648", "118989_W202649"]
    last = weeks[-1]
    assert last.metadata["week_start_int"] == 20261130 and last.metadata["week_end_int"] == 20261206
    assert last.metadata["start_nav"] == "100.4000" and last.metadata["end_nav"] == "103.0000"
    assert last.metadata["trading_days"] == 5
    assert last.text == ("HDFC Mid Cap, week of 30 Nov 2026: NAV went from ₹100.4000 on 30 Nov 2026 to "
                         "₹103.0000 on 04 Dec 2026, change +2.59% over 5 trading days.")
    assert weeks[0].metadata["trading_days"] == 1  # 20 Nov is the only record in its week


def test_weekly_chunks_can_be_limited_to_given_weeks():
    only = chunker.weekly_chunks(118989, make_records(), weeks=[date(2026, 11, 23)])
    assert [w.id for w in only] == ["118989_W202648"]


def test_split_text_pieces_are_at_most_400_with_about_50_overlap():
    words = " ".join(f"word{i:03d}" for i in range(200))   # 1,599 characters
    pieces = chunker.split_text(words)
    assert len(pieces) > 3 and all(len(p) <= 400 for p in pieces)
    for a, b in zip(pieces, pieces[1:]):
        overlap = next(k for k in range(min(len(a), len(b)), 0, -1) if a.endswith(b[:k]))
        assert 30 <= overlap <= 50, overlap
        assert not b.startswith(" ") and b.split()[0].startswith("word")   # no cut words


def test_knowledge_chunks_are_small_with_sources_and_fund_codes():
    chunks = chunker.knowledge_chunks()
    assert chunks and all(len(c.text) <= config.CHUNK_SIZE for c in chunks)
    sources = {c.metadata["source"] for c in chunks}
    assert {"glossary.md", "methodology.md"} | {f"funds/{code}.md" for code in config.SCHEME_CODES} <= sources
    assert all(c.metadata["scheme_code"] == (int(c.metadata["source"][6:-3]) if c.metadata["source"].startswith("funds/") else 0) for c in chunks)
    assert chunks[0].id.startswith("kb_") and len({c.id for c in chunks}) == len(chunks)
    assert not any("₹" in c.text or "%" in c.text for c in chunks)   # no NAV values or returns


def test_chunker_is_repeatable():
    a = chunker.knowledge_chunks() + chunker.intent_chunks() + chunker.weekly_chunks(118989, make_records())
    b = chunker.knowledge_chunks() + chunker.intent_chunks() + chunker.weekly_chunks(118989, make_records())
    assert [(c.id, c.text) for c in a] == [(c.id, c.text) for c in b]


def test_intent_examples_cover_every_intent():
    assert set(INTENT_EXAMPLES) == {"change", "latest_nav", "threshold", "risk", "compare", "knowledge",
                                    "prediction", "advice", "off_topic"}
    assert all(8 <= len(v) <= 10 for v in INTENT_EXAMPLES.values())
    ids = [c.id for c in chunker.intent_chunks()]
    assert ids[0] == "intent_change_0" and len(set(ids)) == len(ids)
