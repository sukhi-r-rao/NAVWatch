"""NAVWatch configuration: the 5 tracked funds, paths, schedule times, limits and flags.

The fund list lives here so it can be changed by editing this one file (no UI for it).
"""

from __future__ import annotations

import logging
import os
from logging.handlers import RotatingFileHandler
from pathlib import Path

try:  # optional: load a local .env file (ANTHROPIC_API_KEY, NAVWATCH_READ_ONLY)
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
except ImportError:  # pragma: no cover - python-dotenv is in requirements.txt
    pass

# --- The 5 funds (section 4). Order here is the fixed display order everywhere. ---
FUNDS = [
    {
        "scheme_code": 151750,
        "short_name": "HDFC Defence",
        "aliases": ["defence", "defense"],
        "groww_url": "https://groww.in/mutual-funds/hdfc-defence-fund-direct-growth",
    },
    {
        "scheme_code": 118955,
        "short_name": "HDFC Flexi Cap",
        "aliases": ["flexi cap", "flexicap", "equity fund"],
        "groww_url": "https://groww.in/mutual-funds/hdfc-equity-fund-direct-growth",
    },
    {
        "scheme_code": 118989,
        "short_name": "HDFC Mid Cap",
        "aliases": ["mid cap", "midcap"],
        "groww_url": "https://groww.in/mutual-funds/hdfc-mid-cap-fund-direct-growth",
    },
    {
        "scheme_code": 119016,
        "short_name": "HDFC Short Term",
        "aliases": ["short term", "debt"],
        "groww_url": "https://groww.in/mutual-funds/hdfc-short-term-fund-direct-plan-growth",
    },
    {
        "scheme_code": 130503,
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
DB_PATH = "data/navwatch.db"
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
AI_PARSER_ENABLED = True  # AI mode still needs ANTHROPIC_API_KEY to be set
AI_MODEL = "claude-haiku-5-5"
AI_TIMEOUT_SECONDS = 10
DISCLAIMER = "Past performance doesn't guarantee future returns."

FUNDS_BY_CODE = {f["scheme_code"]: f for f in FUNDS}
SCHEME_CODES = [f["scheme_code"] for f in FUNDS]


def db_path() -> Path:
    """Absolute path of the SQLite file (NAVWATCH_DB_PATH overrides DB_PATH)."""
    override = os.environ.get("NAVWATCH_DB_PATH")
    return Path(override) if override else PROJECT_ROOT / DB_PATH


def ai_mode_active() -> bool:
    """True when the optional AI question parser should be used."""
    return AI_PARSER_ENABLED and bool(os.environ.get("ANTHROPIC_API_KEY"))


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
