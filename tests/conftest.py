"""Shared test fixtures. No test calls the internet or a real AI API."""

from __future__ import annotations

import json
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from navwatch import db  # noqa: E402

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


@pytest.fixture
def conn(tmp_path):
    c = db.connect(tmp_path / "test.db")
    yield c
    c.close()


@pytest.fixture(autouse=True)
def no_ai_key(monkeypatch):
    """Make sure AI mode is never on by accident in tests."""
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
