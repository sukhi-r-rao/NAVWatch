"""Step 3 – Chunk (v2 section 8): text + metadata + a stable id, in four types.

  A  daily record   one per fund per date           → collection nav_records
  B  weekly window  one per fund per Mon–Sun week   → collection nav_records
  C  knowledge      paragraphs of knowledge/*.md     → collection knowledge
  D  intent example one per example question         → collection intents

Stable ids mean re-running never creates duplicates. Exact values (NAVs, changes) live in the
metadata as strings; the text is only what gets embedded and searched.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Iterable, Sequence

from . import calculations as calc
from . import config
from .cleaner import CleanRecord
from .intents import INTENT_EXAMPLES

fd = calc.fmt_date
_MINUS = re.compile(r"-(?=[₹\d])")


def ui(text: str) -> str:
    """Use the real minus sign (−) before numbers, as everywhere in the UI."""
    return _MINUS.sub("−", text)


def date_int(d: date) -> int:
    """04 Dec 2026 → 20261204."""
    return d.year * 10000 + d.month * 100 + d.day


@dataclass(frozen=True)
class Chunk:
    """One unit stored in ChromaDB: id, the text that is embedded, and metadata."""

    id: str
    text: str
    metadata: dict = field(default_factory=dict)


# --------------------------------------------------------------------------- Type A – daily records


def daily_chunk(r: CleanRecord, fetched_at: str = "") -> Chunk:
    """Type A. `fetched_at` (ISO IST) records when the NAV was saved; it is not part of the text."""
    name = f"{r.fund} ({r.scheme_code}) NAV on {fd(r.date)} was {calc.fmt_nav(r.nav)}"
    if r.daily_change_pct is None or r.prev_date is None:
        text = f"{name}."
    else:
        text = ui(f"{name}, {calc.fmt_pct(r.daily_change_pct)} from the previous NAV on {fd(r.prev_date)}.")
    meta = {
        "type": "daily",
        "scheme_code": r.scheme_code,
        "fund": r.fund,
        "date_int": date_int(r.date),
        "date_iso": r.date.isoformat(),
        "nav": calc.fmt_exact(r.nav),
        "daily_change_pct": "" if r.daily_change_pct is None else str(r.daily_change_pct),
        "prev_date_iso": r.prev_date.isoformat() if r.prev_date else "",
        "is_anchor": r.is_anchor,
        "fetched_at": fetched_at,
    }
    return Chunk(f"{r.scheme_code}_{r.date:%Y%m%d}", text, meta)


# --------------------------------------------------------------------------- Type B – weekly windows


def week_of(d: date) -> tuple[date, date]:
    """(Monday, Sunday) of the calendar week containing d."""
    monday = d - timedelta(days=d.weekday())
    return monday, monday + timedelta(days=6)


def weekly_chunks(scheme_code: int, records: Sequence[tuple[date, Decimal]],
                  weeks: Iterable[date] | None = None) -> list[Chunk]:
    """Type B: one chunk per Monday–Sunday week that has records (or only the given weeks' Mondays).

    The change runs from the week's first record to its last; all numbers come from calculations.py.
    Numbers shown to users are always recalculated from daily records.
    """
    fund = config.FUNDS_BY_CODE.get(scheme_code, {}).get("short_name", str(scheme_code))
    by_week: dict[date, list[tuple[date, Decimal]]] = {}
    for d, nav in calc.sort_records(records):
        by_week.setdefault(week_of(d)[0], []).append((d, nav))
    wanted = set(weeks) if weeks is not None else set(by_week)
    out = []
    for monday in sorted(wanted & set(by_week)):
        recs = by_week[monday]
        (d0, n0), (d1, n1) = recs[0], recs[-1]
        pct = calc.pct_change(n1, n0)
        iso_year, iso_week, _ = monday.isocalendar()
        days = len(recs)
        text = ui(f"{fund}, week of {fd(monday)}: NAV went from {calc.fmt_nav(n0)} on {fd(d0)} to "
                  f"{calc.fmt_nav(n1)} on {fd(d1)}, change {calc.fmt_pct(pct)} over {days} trading "
                  f"day{'s' if days != 1 else ''}.")
        meta = {
            "type": "weekly",
            "scheme_code": scheme_code,
            "fund": fund,
            "week_start_int": date_int(monday),
            "week_end_int": date_int(week_of(monday)[1]),
            "start_nav": calc.fmt_exact(n0),
            "end_nav": calc.fmt_exact(n1),
            "change_pct": str(pct),
            "trading_days": days,
        }
        out.append(Chunk(f"{scheme_code}_W{iso_year}{iso_week:02d}", text, meta))
    return out


# --------------------------------------------------------------------------- Type C – knowledge


def split_text(text: str, size: int = config.CHUNK_SIZE, overlap: int = config.CHUNK_OVERLAP) -> list[str]:
    """Split a long paragraph into pieces of at most `size` characters that overlap by about
    `overlap` characters, breaking at the nearest space so no word is cut."""
    text = " ".join(text.split())
    if len(text) <= size:
        return [text] if text else []
    pieces, start = [], 0
    while start < len(text):
        end = min(start + size, len(text))
        if end < len(text):
            space = text.rfind(" ", start + 1, end + 1)
            if space > start:
                end = space
        pieces.append(text[start:end].strip())
        if end >= len(text):
            break
        nxt = max(end - overlap, start + 1)
        space = text.find(" ", nxt, end)          # start the next piece at a word boundary
        start = space + 1 if space != -1 else nxt
    return [p for p in pieces if p]


def _paragraphs(markdown: str) -> list[str]:
    """Split on blank lines; drop heading-only paragraphs and markdown markers."""
    out = []
    for block in re.split(r"\n\s*\n", markdown):
        lines = [ln for ln in block.strip().splitlines() if ln.strip() and not ln.lstrip().startswith("#")]
        if not lines:
            continue
        text = " ".join(ln.strip().lstrip("-* ").strip() for ln in lines)
        out.append(re.sub(r"\*\*|__|`", "", text))
    return out


def knowledge_chunks(directory: Path | None = None) -> list[Chunk]:
    """Type C: one chunk per paragraph (or 400-character piece) of every knowledge/*.md file."""
    root = Path(directory) if directory else config.PROJECT_ROOT / config.KNOWLEDGE_DIR
    out = []
    for path in sorted(root.rglob("*.md")):
        source = path.relative_to(root).as_posix()           # e.g. "glossary.md", "funds/118989.md"
        code = int(path.stem) if path.parent.name == "funds" and path.stem.isdigit() else 0
        n = 0
        for para in _paragraphs(path.read_text(encoding="utf-8")):
            for piece in split_text(para):
                meta = {"type": "knowledge", "source": source, "scheme_code": code}
                out.append(Chunk(f"kb_{path.stem}_{n}", piece, meta))
                n += 1
    return out


# --------------------------------------------------------------------------- Type D – intent examples


def intent_chunks() -> list[Chunk]:
    """Type D: every example question in intents.py, labelled with its intent.

    Fund names are masked to "the fund" (questions.mask_funds) so that an example's intent, not
    the fund it happens to mention, is what a new question is compared with."""
    from .questions import mask_funds

    return [Chunk(f"intent_{intent}_{n}", mask_funds(q), {"type": "intent", "intent": intent, "example": q})
            for intent, examples in INTENT_EXAMPLES.items() for n, q in enumerate(examples)]
