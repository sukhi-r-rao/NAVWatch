"""Step 5 – Store (v2 section 10): ChromaDB, the project's only data store.

Collections (all cosine distance):
  nav_records  Type A daily chunks + Type B weekly chunks   (embedded)
  knowledge    Type C chunks                                 (embedded)
  intents      Type D chunks                                 (embedded)
  run_log      one entry per run per fund                    (fixed 384-zero vector, never searched)

Numbers are read ONLY with get_daily_records(): an exact metadata-filter read (fund + date range),
never similarity search. Similarity search (search()) is for understanding questions and finding
explanation text.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Callable, Sequence

import chromadb
import chromadb.api.client
import chromadb.errors
from chromadb.config import Settings

from . import config
from .chunker import Chunk

NAV_RECORDS, KNOWLEDGE, INTENTS, RUN_LOG = "nav_records", "knowledge", "intents", "run_log"
COLLECTIONS = (NAV_RECORDS, KNOWLEDGE, INTENTS, RUN_LOG)
ZERO_VECTOR = [0.0] * config.EMBED_DIM
MAX_DATE_INT = 99991231

Embedder = Callable[[list[str]], list[list[float]]]


@dataclass(frozen=True)
class Hit:
    """One similarity-search result."""

    id: str
    document: str
    metadata: dict
    similarity: float  # 1 − cosine distance


def _default_embedder(texts: list[str]) -> list[list[float]]:
    from .embedder import embed

    return embed(texts)


_clients: dict[str, "chromadb.ClientAPI"] = {}
_generation = 0  # bumped by reset_clients(); every VectorStore reconnects when it changes


def _client_for(path: Path):
    """One ChromaDB client per folder per process (two clients on one folder can race)."""
    key = str(path.resolve())
    if key not in _clients:
        _clients[key] = chromadb.PersistentClient(path=str(path), settings=Settings(anonymized_telemetry=False))
    return _clients[key]


def reset_clients() -> None:
    """Drop every cached ChromaDB client so the next use opens fresh ones.

    Why: ChromaDB 1.x sometimes fails to search a collection that the same process has just
    written ("Error creating hnsw segment reader: Nothing found on disk"), and the cached reader
    stays broken – waiting does not help. A fresh client reads the index from disk correctly
    (measured: 17 of 17 failures recovered; a database opened by a new process never failed).
    ChromaDB shares its internals between clients, so all of them are reset together, and every
    VectorStore reconnects on its next call."""
    global _generation
    chromadb.api.client.SharedSystemClient.clear_system_cache()
    _clients.clear()
    _generation += 1


def _is_index_read_error(exc: Exception) -> bool:
    text = str(exc)
    return "hnsw segment reader" in text or "Nothing found on disk" in text


class VectorStore:
    """A ChromaDB PersistentClient at data/chroma (or another folder, e.g. in tests)."""

    def __init__(self, path: str | Path | None = None, embedder: Embedder | None = None):
        self.path = Path(path) if path else config.chroma_path()
        self.path.mkdir(parents=True, exist_ok=True)
        self.embed = embedder or _default_embedder
        self._connect()

    def _connect(self) -> None:
        self.client = _client_for(self.path)
        self._cols = {name: self.client.get_or_create_collection(
            name, metadata={"hnsw:space": "cosine"}, embedding_function=None) for name in COLLECTIONS}
        self._gen = _generation

    def collection(self, name: str):
        if self._gen != _generation:  # another store reset the clients: reconnect
            self._connect()
        return self._cols[name]

    def count(self, name: str) -> int:
        return self.collection(name).count()

    # ----------------------------------------------------------------------- writing

    def upsert_chunks(self, name: str, chunks: Sequence[Chunk], vectors: Sequence[Sequence[float]]) -> None:
        """collection.upsert(ids, documents, metadatas, embeddings). The same id twice = one chunk."""
        if not chunks:
            return
        self.collection(name).upsert(ids=[c.id for c in chunks], documents=[c.text for c in chunks],
                                metadatas=[c.metadata for c in chunks], embeddings=[list(v) for v in vectors])

    def add_new(self, name: str, chunks: Sequence[Chunk]) -> int:
        """Embed and upsert only chunks that are new or whose text changed (identical id + text are
        skipped, which keeps re-runs fast and leaves the stored metadata alone). Returns how many
        ids did not exist before."""
        if not chunks:
            return 0
        existing = self.collection(name).get(ids=[c.id for c in chunks], include=["documents"])
        stored = dict(zip(existing["ids"], existing["documents"]))
        todo = [c for c in chunks if stored.get(c.id) != c.text]
        if todo:
            self.upsert_chunks(name, todo, self.embed([c.text for c in todo]))
        return sum(1 for c in chunks if c.id not in stored)

    def delete_missing(self, name: str, keep_ids: set[str]) -> int:
        """Remove chunks whose ids are no longer produced (e.g. a knowledge paragraph was deleted)."""
        stale = [i for i in self.collection(name).get(include=[])["ids"] if i not in keep_ids]
        if stale:
            self.collection(name).delete(ids=stale)
        return len(stale)

    # ----------------------------------------------------------------------- exact reads (numbers)

    def get_daily_records(self, scheme_code: int, start_int: int = 0, end_int: int = MAX_DATE_INT) -> list[dict]:
        """Daily records of one fund with start_int ≤ date_int ≤ end_int, oldest first.

        The ONLY way NAV numbers are read: an exact metadata filter, never similarity.
        Each record is its metadata plus `date` (datetime.date) and `nav` (Decimal).
        """
        res = self.collection(NAV_RECORDS).get(
            where={"$and": [{"type": "daily"}, {"scheme_code": scheme_code},
                            {"date_int": {"$gte": start_int}}, {"date_int": {"$lte": end_int}}]},
            include=["metadatas"])
        out = []
        for m in res["metadatas"]:
            rec = dict(m)
            rec["date"] = date.fromisoformat(m["date_iso"])
            rec["nav"] = Decimal(m["nav"])
            out.append(rec)
        return sorted(out, key=lambda r: r["date_int"])

    def get_navs(self, scheme_code: int) -> list[tuple[date, Decimal]]:
        """All stored (date, NAV) pairs of one fund, oldest first (what calculations.py takes)."""
        return [(r["date"], r["nav"]) for r in self.get_daily_records(scheme_code)]

    def latest_date(self, scheme_code: int) -> date | None:
        """Largest date stored for that fund, or None."""
        recs = self.get_daily_records(scheme_code)
        return recs[-1]["date"] if recs else None

    def latest_record(self, scheme_code: int) -> tuple[date, Decimal] | None:
        recs = self.get_daily_records(scheme_code)
        return (recs[-1]["date"], recs[-1]["nav"]) if recs else None

    def previous_record(self, scheme_code: int, date_int: int) -> dict | None:
        """The latest daily record before a given date."""
        recs = self.get_daily_records(scheme_code, 0, date_int - 1)
        return recs[-1] if recs else None

    def saved_at(self, date_iso: str) -> str | None:
        """When the NAVs for a date were saved (latest fetched_at across funds), as ISO IST."""
        res = self.collection(NAV_RECORDS).get(where={"$and": [{"type": "daily"}, {"date_iso": date_iso}]},
                                          include=["metadatas"])
        stamps = [m.get("fetched_at") for m in res["metadatas"] if m.get("fetched_at")]
        return max(stamps) if stamps else None

    # ----------------------------------------------------------------------- similarity search

    def search(self, name: str, query_vector: Sequence[float], n: int, where: dict | None = None) -> list[Hit]:
        """Similarity search; returns ids, documents, metadatas and similarity (1 − cosine distance)."""
        try:
            res = self._query(name, query_vector, n, where)
        except chromadb.errors.InternalError as exc:
            if not _is_index_read_error(exc):
                raise
            reset_clients()  # see reset_clients(): a fresh client reads the index correctly
            res = self._query(name, query_vector, n, where)
        if res is None:
            return []
        return [Hit(i, d, m, 1.0 - dist) for i, d, m, dist in
                zip(res["ids"][0], res["documents"][0], res["metadatas"][0], res["distances"][0])]

    def _query(self, name: str, query_vector: Sequence[float], n: int, where: dict | None):
        col = self.collection(name)
        total = col.count()
        if not total:
            return None
        return col.query(query_embeddings=[list(query_vector)], n_results=min(n, total), where=where,
                         include=["documents", "metadatas", "distances"])

    # ----------------------------------------------------------------------- run log

    def log_run(self, run_at: datetime, job: str, scheme_code: int, status: str, rows_added: int = 0,
                message: str | None = None) -> str:
        """Add a run_log entry. id "run_{YYYYMMDDHHMMSS}_{scheme_code}"."""
        rid = f"run_{run_at:%Y%m%d%H%M%S}_{scheme_code}"
        col = self.collection(RUN_LOG)
        if col.get(ids=[rid], include=[])["ids"]:  # a seed and a daily run in the same second
            rid = f"{rid}_{job}"
        name = config.FUNDS_BY_CODE.get(scheme_code, {}).get("short_name", str(scheme_code))
        summary = f"{job} run at {run_at.isoformat(timespec='seconds')}: {name} {status}, {rows_added} rows added"
        col.upsert(ids=[rid], documents=[summary], embeddings=[ZERO_VECTOR], metadatas=[{
            "run_at": run_at.isoformat(timespec="seconds"), "job": job, "scheme_code": scheme_code,
            "status": status, "rows_added": int(rows_added), "message": message or ""}])
        return rid

    def run_entries(self) -> list[dict]:
        """Every run_log entry, newest first."""
        metas = self.collection(RUN_LOG).get(include=["metadatas"])["metadatas"]
        return sorted((dict(m) for m in metas), key=lambda m: m["run_at"], reverse=True)

    def recent_runs(self, limit: int = 14) -> list[list[dict]]:
        """The latest `limit` runs, newest first; each run is its run_log entries (one per fund)."""
        runs: dict[str, list[dict]] = {}
        for m in self.run_entries():
            runs.setdefault(m["run_at"], []).append(m)
        return list(runs.values())[:limit]


# --------------------------------------------------------------------------- module-level helpers

_default: VectorStore | None = None


def get_store() -> VectorStore:
    """The process-wide store at data/chroma."""
    global _default
    if _default is None or _default.path != config.chroma_path():
        _default = VectorStore()
    return _default
