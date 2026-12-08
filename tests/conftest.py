"""Shared test fixtures. No test calls the internet. Embeddings use the locally cached ONNX model."""

from __future__ import annotations

import json
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

FIXTURES = ROOT / "tests" / "fixtures"

# Fixed test dataset from section 16.1.
DATASET_CSV = """2026-11-20,100.0000
2026-11-23,101.0000
2026-11-24,100.5000
2026-11-25,102.6000
2026-11-26,102.6000
2026-11-27,100.0000
2026-11-30,100.4000
2026-12-01,101.4000
2026-12-02,101.0000
2026-12-03,103.2000
2026-12-04,103.0000"""


def make_records(text: str = DATASET_CSV):
    return [(date.fromisoformat(a), Decimal(b)) for a, b in (line.split(",") for line in text.split())]


@pytest.fixture
def records():
    return make_records()


@pytest.fixture
def all_navs(records):
    from navwatch import config

    return {code: records for code in config.SCHEME_CODES}


def load_fixture(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text())


FIXTURE_TODAY = date(2026, 12, 7)


def dataset_rows(text: str = DATASET_CSV) -> list[dict]:
    """Section 17.1 as MFapi "data" rows (dd-mm-yyyy, newest first like the real API)."""
    rows = [{"date": date.fromisoformat(d).strftime("%d-%m-%Y"), "nav": n} for d, n in (l.split(",") for l in text.split())]
    return list(reversed(rows))


def fixture_fetcher(code: int) -> dict:
    """A loader replacement that returns the saved real response for a fund (no internet)."""
    return load_fixture(f"{code}.json")


@pytest.fixture(scope="session")
def section17_store(tmp_path_factory):
    """Read-only store: the section 17 dataset stored for all 5 funds, plus knowledge and intents."""
    from datetime import datetime

    from navwatch import cleaner, config, seed
    from navwatch.vectordb import VectorStore

    store = VectorStore(tmp_path_factory.mktemp("chroma17"))
    seed.seed_reference(store)
    run_at = datetime(2026, 12, 4, 23, 30, tzinfo=config.IST)
    for code in config.SCHEME_CODES:
        seed.store_records(store, code, cleaner.clean(dataset_rows(), code, date(2026, 12, 4)), run_at)
        store.log_run(run_at, "seed", code, "ok", 11)
    return store


@pytest.fixture(scope="session")
def fixture_store(tmp_path_factory):
    """Read-only store seeded from the saved real responses (tests/fixtures/{code}.json)."""
    from navwatch import seed
    from navwatch.vectordb import VectorStore

    store = VectorStore(tmp_path_factory.mktemp("chroma_real"))
    seed.seed_all(store, FIXTURE_TODAY, fixture_fetcher)
    return store
