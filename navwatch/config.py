"""NAVWatch configuration (v2 spec section 15.3): funds, aliases, paths, times, limits, thresholds.

The fund list lives here so it can be changed by editing this one file (no UI for it).
"""

from __future__ import annotations

import logging
import os
from datetime import date, datetime
from logging.handlers import RotatingFileHandler
from pathlib import Path
from zoneinfo import ZoneInfo

try:  # optional: load a local .env file (NAVWATCH_READ_ONLY, NAVWATCH_CHROMA_PATH)
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
except ImportError:  # pragma: no cover - python-dotenv is in requirements.txt
    pass

# --- The 5 funds (v2 section 3). Order here is the fixed display order everywhere. ---
FUNDS = [
    {
        "scheme_code": 151750,
        "official_name": "HDFC Defence Fund - Direct Plan - Growth Option",
        "short_name": "HDFC Defence",
        "aliases": ["defence", "defense"],
        "groww_url": "https://groww.in/mutual-funds/hdfc-defence-fund-direct-growth",
    },
    {
        "scheme_code": 118955,
        "official_name": "HDFC Flexi Cap Fund - Direct Plan - Growth Option",
        "short_name": "HDFC Flexi Cap",
        "aliases": ["flexi cap", "flexicap", "equity fund"],
        "groww_url": "https://groww.in/mutual-funds/hdfc-equity-fund-direct-growth",
    },
    {
        "scheme_code": 118989,
        "official_name": "HDFC Mid Cap Fund - Direct Plan - Growth Option",
        "short_name": "HDFC Mid Cap",
        "aliases": ["mid cap", "midcap"],
        "groww_url": "https://groww.in/mutual-funds/hdfc-mid-cap-fund-direct-growth",
    },
    {
        "scheme_code": 119016,
        "official_name": "HDFC Short Term Fund - Direct Plan - Growth Option",
        "short_name": "HDFC Short Term",
        "aliases": ["short term", "debt"],
        "groww_url": "https://groww.in/mutual-funds/hdfc-short-term-fund-direct-plan-growth",
    },
    {
        "scheme_code": 130503,
        "official_name": "HDFC Small Cap Fund - Direct Plan - Growth Option",
        "short_name": "HDFC Small Cap",
        "aliases": ["small cap", "smallcap"],
        "groww_url": "https://groww.in/mutual-funds/hdfc-small-cap-fund-direct-growth",
    },
]

# One distinct colour per fund, used in every chart (frontend spec section 3.1).
FUND_COLOURS = {
    151750: "#2F5DA8",  # HDFC Defence – royal ink
    118955: "#1F8A8A",  # HDFC Flexi Cap – teal
    118989: "#C27C0E",  # HDFC Mid Cap – ochre
    119016: "#6B7A8F",  # HDFC Short Term – slate
    130503: "#A23B72",  # HDFC Small Cap – plum
}

# Fund category shown in --ink-soft next to the name (from MFapi meta.scheme_category).
FUND_CATEGORIES = {
    151750: "Equity · Sectoral (defence)",
    118955: "Equity · Flexi cap",
    118989: "Equity · Mid cap",
    119016: "Debt · Short duration",
    130503: "Equity · Small cap",
}

PROJECT_ROOT = Path(__file__).resolve().parent.parent
CHROMA_PATH = "data/chroma"           # the vector database: the project's only data store
KNOWLEDGE_DIR = "knowledge"           # markdown sources of the knowledge chunks
LOG_PATH = "logs/navwatch.log"
TIMEZONE = "Asia/Kolkata"
HISTORY_DAYS = 30
DAILY_RUN_TIME = "23:30"
CATCHUP_RUN_TIME = "09:00"
DEFAULT_THRESHOLD = 1.0
THRESHOLD_MIN, THRESHOLD_MAX = 0.1, 10.0
API_BASE_URL = "https://api.mfapi.in/mf"
API_TIMEOUT_SECONDS = 15
API_RETRY_DELAYS = (5, 15, 45)  # seconds to wait before retry 1, 2 and 3
STALE_DATA_DAYS = 4
READ_ONLY = os.environ.get("NAVWATCH_READ_ONLY") == "1"
DISCLAIMER = "Past performance doesn't guarantee future returns."

# --- Embeddings and retrieval (v2 sections 8–11) ---
EMBED_MODEL = "all-MiniLM-L6-v2"      # run with ONNX Runtime (ChromaDB's built-in export of this model)
EMBED_DIM = 384
EMBED_BATCH_SIZE = 64
INTENT_MIN_SIMILARITY = 0.45          # below this the question is off-topic
FUND_MIN_SIMILARITY = 0.50            # fund chosen from fund knowledge chunks
KNOWLEDGE_MIN_SIMILARITY = 0.40       # below this: "I don't have an explanation for that yet."
CHUNK_SIZE, CHUNK_OVERLAP = 400, 50   # characters, for knowledge chunks

IST = ZoneInfo(TIMEZONE)

FUNDS_BY_CODE = {f["scheme_code"]: f for f in FUNDS}
SCHEME_CODES = [f["scheme_code"] for f in FUNDS]


def chroma_path() -> Path:
    """Absolute path of the ChromaDB folder (NAVWATCH_CHROMA_PATH overrides CHROMA_PATH)."""
    override = os.environ.get("NAVWATCH_CHROMA_PATH")
    return Path(override) if override else PROJECT_ROOT / CHROMA_PATH


def now_ist() -> datetime:
    """Current date and time in IST."""
    return datetime.now(IST)


def today_ist() -> date:
    """Current date in IST."""
    return now_ist().date()


_logging_ready = False


def get_logger(name: str = "navwatch") -> logging.Logger:
    """Return a logger that writes timestamped lines to logs/navwatch.log."""
    global _logging_ready
    root = logging.getLogger("navwatch")
    if not _logging_ready:
        root.setLevel(logging.INFO)
        fmt = logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
        try:
            log_file = PROJECT_ROOT / LOG_PATH
            log_file.parent.mkdir(parents=True, exist_ok=True)
            handler: logging.Handler = RotatingFileHandler(
                log_file, maxBytes=1_000_000, backupCount=3, encoding="utf-8"
            )
        except OSError:  # read-only file system: fall back to stderr
            handler = logging.StreamHandler()
        handler.setFormatter(fmt)
        root.addHandler(handler)
        _logging_ready = True
    return logging.getLogger(name)
