"""Phase 5 – Vector database and seed (v2 sections 10 and 14). Temporary Chroma folders only."""

from datetime import date, datetime
from decimal import Decimal

import pytest

from navwatch import chunker, cleaner, config, embedder, seed
from navwatch.vectordb import INTENTS, KNOWLEDGE, NAV_RECORDS, RUN_LOG, VectorStore
from tests.conftest import load_fixture

TODAY = date(2026, 12, 7)
RUN_AT = datetime(2026, 12, 7, 23, 30, tzinfo=config.IST)


def fixture_fetcher(code):
    return load_fixture(f"{code}.json")


@pytest.fixture
def store(tmp_path):
    return VectorStore(tmp_path / "chroma")


def test_collections_exist_with_cosine_space(store):
    for name in (NAV_RECORDS, KNOWLEDGE, INTENTS, RUN_LOG):
        assert store.collection(name).metadata["hnsw:space"] == "cosine"


def test_upserting_the_same_day_twice_leaves_one_chunk(store):
    rec = cleaner.clean([{"date": "04-12-2026", "nav": "231.59500"}], 118989, date(2026, 12, 4))
    chunk = chunker.daily_chunk(rec[0])
    store.upsert_chunks(NAV_RECORDS, [chunk], embedder.embed([chunk.text]))
    store.upsert_chunks(NAV_RECORDS, [chunk], embedder.embed([chunk.text]))
    assert store.count(NAV_RECORDS) == 1
    assert store.add_new(NAV_RECORDS, [chunk]) == 0 and store.count(NAV_RECORDS) == 1


def test_get_daily_records_returns_exact_dates_sorted_with_exact_navs(store):
    seed.seed_fund(store, 118989, TODAY, fixture_fetcher, RUN_AT)
    recs = store.get_daily_records(118989, 20261201, 20261204)
    assert [r["date_iso"] for r in recs] == ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]
    raw = {r["date"]: r["nav"] for r in load_fixture("118989.json")["data"]}
    assert all(isinstance(r["nav"], Decimal) for r in recs)
    assert [format(r["nav"], "f") for r in recs] == [raw[f"{d}-12-2026"] for d in ("01", "02", "03", "04")]  # exact
    assert [m["nav"] for m in store.collection(NAV_RECORDS).get(ids=["118989_20261204"])["metadatas"]] == ["231.59500"]


def test_latest_and_previous_record(store):
    seed.seed_fund(store, 118989, TODAY, fixture_fetcher, RUN_AT)
    assert store.latest_date(118989) == date(2026, 12, 7)
    assert store.previous_record(118989, 20261207)["date_iso"] == "2026-12-04"   # weekend skipped
    assert store.latest_date(151750) is None


def test_seed_is_repeatable_and_adds_nothing_the_second_time(store):
    first = seed.seed_all(store, TODAY, fixture_fetcher)
    counts = {name: store.count(name) for name in (NAV_RECORDS, KNOWLEDGE, INTENTS)}
    daily = {code: len(store.get_daily_records(code)) for code in config.SCHEME_CODES}
    assert all(r.status == "ok" for r in first)
    assert all(19 <= n <= 23 for n in daily.values()), daily            # about 21–22 per fund
    second = seed.seed_all(store, TODAY, fixture_fetcher)
    assert [r.rows_added for r in second] == [0] * 5 and all(r.status == "no_new_data" for r in second)
    assert {name: store.count(name) for name in (NAV_RECORDS, KNOWLEDGE, INTENTS)} == counts
    assert counts[KNOWLEDGE] == len(chunker.knowledge_chunks()) and counts[INTENTS] == len(chunker.intent_chunks())
    weekly = store.collection(NAV_RECORDS).get(where={"type": "weekly"})["ids"]
    assert "118989_W202649" in weekly


def test_seed_logs_each_fund_and_continues_after_an_error(store):
    def flaky(code):
        if code == 118955:
            raise seed.loader.LoadError("gave up after 4 attempts: Timeout")
        return fixture_fetcher(code)

    results = seed.seed_all(store, TODAY, flaky)
    assert [r.status for r in results] == ["ok", "error", "ok", "ok", "ok"]
    run = store.recent_runs(1)[0]
    assert len(run) == 5 and {m["status"] for m in run} == {"ok", "error"}
    assert next(m for m in run if m["scheme_code"] == 118955)["message"].startswith("gave up")


def test_similarity_search_finds_the_glossary_for_what_is_nav(store):
    seed.seed_reference(store)
    hits = store.search(KNOWLEDGE, embedder.embed_query("What is NAV?"), 3)
    assert hits[0].metadata["source"] == "glossary.md" and hits[0].similarity > 0.4
    fund_hit = store.search(KNOWLEDGE, embedder.embed_query("What does the defence fund invest in?"), 1,
                            where={"scheme_code": {"$ne": 0}})[0]
    assert fund_hit.metadata["scheme_code"] == 151750


def test_search_recovers_from_chromadbs_index_read_error(tmp_path, monkeypatch):
    """ChromaDB sometimes can't read a search index the same process just wrote ("Nothing found on
    disk"). search() then resets the clients and retries once; other open stores keep working."""
    import chromadb.errors

    from navwatch import vectordb

    a = VectorStore(tmp_path / "a")
    b = VectorStore(tmp_path / "b")
    seed.seed_reference(a)
    seed.seed_reference(b)
    q = embedder.embed_query("What is NAV?")
    real_query, calls = VectorStore._query, []

    def flaky(self, *args):
        calls.append(self.path)
        if len(calls) == 1:
            raise chromadb.errors.InternalError(
                "Error executing plan: Internal error: Error creating hnsw segment reader: Nothing found on disk")
        return real_query(self, *args)

    monkeypatch.setattr(VectorStore, "_query", flaky)
    before = vectordb._generation
    hits = a.search(KNOWLEDGE, q, 3)
    assert hits and hits[0].metadata["source"] == "glossary.md"
    assert len(calls) == 2 and vectordb._generation == before + 1          # reset once, retried once
    assert b.search(INTENTS, q, 3) and b.count(KNOWLEDGE) == a.count(KNOWLEDGE)  # other store reconnected


def test_other_search_errors_are_not_swallowed(tmp_path, monkeypatch):
    import chromadb.errors

    s = VectorStore(tmp_path / "c")
    seed.seed_reference(s)

    def broken(self, *args):
        raise chromadb.errors.InternalError("something else went wrong")

    monkeypatch.setattr(VectorStore, "_query", broken)
    with pytest.raises(chromadb.errors.InternalError, match="something else"):
        s.search(KNOWLEDGE, embedder.embed_query("What is NAV?"), 3)
