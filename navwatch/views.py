"""Display-ready view models for the API and the nightly snapshot (frontend spec section 12).

Every number is returned twice: an exact decimal string for logic/chart positions and a
ready-to-show *_display string. The frontend never does arithmetic on NAVs or percentages.
All maths is delegated to calculations.py and replies to answer.py / responder.py.
NAVs are read from the vector database only by exact metadata filters (VectorStore.get_navs).
"""

from __future__ import annotations

import re
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Mapping, Sequence

from . import calculations as calc
from . import answer as answering
from . import config, guardrails, responder
from .vectordb import VectorStore

Record = tuple[date, Decimal]
fd = calc.fmt_date
PERIODS = (1, 7, 14, 30)
SUGGESTED_QUESTION = "How has this fund's NAV changed this week?"

RISK_INFO = {
    "volatility": "How much the daily changes varied. Higher means bigger day-to-day swings.",
    "max_drawdown": "The biggest fall from an earlier high point to a later low, in the past 30 days.",
    "best_day": "The largest one-day rise compared with the previous entry.",
    "worst_day": "The largest one-day fall compared with the previous entry.",
    "up_down": "How many trading days ended higher, lower or unchanged.",
}


# --------------------------------------------------------------------------- display helpers

_MINUS = re.compile(r"(?<![\w])-(?=[₹\d])")


def ui(text: str) -> str:
    """Use the real minus sign (−) for negative values in UI strings."""
    return _MINUS.sub("−", text)


def pct_display(value: Decimal | None, signed: bool = True) -> str | None:
    """+1.43% / −0.87% / 0.00% with the real minus sign."""
    return None if value is None else ui(calc.fmt_pct(value, signed))


def nav_display(value: Decimal | None) -> str | None:
    """₹231.5950."""
    return None if value is None else calc.fmt_nav(value)


def rupee_change_display(value: Decimal) -> str:
    """+₹1.3596 / −₹0.2000."""
    return ui(calc.fmt_rupee_change(value))


def direction(value: Decimal) -> str:
    """'up', 'down' or 'flat' judged on the 2-decimal display value (0.00% is flat)."""
    q = value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return "up" if q > 0 else "down" if q < 0 else "flat"


def short_date(d: date) -> str:
    """04 Dec."""
    return fd(d)[:6]


def date_range_display(start: date, end: date) -> str:
    """'05 Nov – 04 Dec 2026' (year once when both dates share it)."""
    if start == end:
        return fd(end)
    if start.year == end.year:
        return f"{short_date(start)} – {fd(end)}"
    return f"{fd(start)} – {fd(end)}"


def threshold_display(t: Decimal) -> str:
    """±1.0%."""
    return f"±{t.quantize(Decimal('0.1'), rounding=ROUND_HALF_UP)}%"


def to_threshold(value) -> Decimal:
    """Clamp a threshold to 0.1–10.0 as a Decimal."""
    t = Decimal(str(value))
    return min(max(t, Decimal(str(config.THRESHOLD_MIN))), Decimal(str(config.THRESHOLD_MAX)))


def identity(code: int, store: VectorStore | None = None) -> dict:
    """Fund identity block (code, names, category, colour, Groww URL)."""
    cfg = config.FUNDS_BY_CODE[code]
    official = cfg["official_name"]
    return {
        "scheme_code": code,
        "short_name": cfg["short_name"],
        "official_name": official,
        "category": config.FUND_CATEGORIES[code],
        "colour": config.FUND_COLOURS[code],
        "groww_url": cfg["groww_url"],
    }


def change_out(r: calc.ChangeResult) -> dict:
    """Serialise a ChangeResult."""
    return {
        "period": r.period_days,
        "pct": str(r.pct),
        "pct_display": pct_display(r.pct),
        "change_display": rupee_change_display(r.change),
        "direction": direction(r.pct),
        "start_date": r.start_date.isoformat(),
        "start_date_display": fd(r.start_date),
        "start_nav_display": nav_display(r.start_nav),
        "end_date": r.end_date.isoformat(),
        "end_date_display": fd(r.end_date),
        "end_nav_display": nav_display(r.end_nav),
        "partial": r.partial,
        "date_range": date_range_display(r.start_date, r.end_date),
    }


def safe_change(recs: Sequence[Record], n: int) -> dict | None:
    """change_out() or None when there is not enough data."""
    try:
        return change_out(calc.change_over_period(recs, n))
    except calc.NotEnoughData:
        return None


def latest_out(recs: Sequence[Record]) -> dict | None:
    """Latest stored NAV."""
    if not recs:
        return None
    d, nav = calc.sort_records(recs)[-1]
    return {"date": d.isoformat(), "date_display": fd(d), "nav": calc.fmt_exact(nav), "nav_display": nav_display(nav)}


def day_out(c: calc.DailyChange, threshold: Decimal | None = None) -> dict:
    """One trading day with its change versus the previous entry."""
    return {
        "date": c.date.isoformat(),
        "date_display": fd(c.date),
        "nav": calc.fmt_exact(c.nav),
        "nav_display": nav_display(c.nav),
        "prev_nav_display": nav_display(c.prev_nav),
        "pct": str(c.pct.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)),
        "pct_display": pct_display(c.pct),
        "direction": direction(c.pct),
        "crossed": None if threshold is None else abs(c.pct) >= threshold,
    }


def risk_out(recs: Sequence[Record]) -> dict:
    """Past-30-days risk figures with display strings and plain-English info."""
    try:
        r = calc.risk_metrics(recs)
    except calc.NotEnoughData:
        return {"enough_data": False, "label": "Past 30 days", "info": RISK_INFO, "date_range": None,
                "volatility_display": "Not enough data", "max_drawdown_display": "Not enough data",
                "drawdown_dates_display": None, "best_day": None, "worst_day": None,
                "up": 0, "down": 0, "flat": 0, "up_down_display": "Not enough data"}
    return {
        "enough_data": True,
        "label": "Past 30 days",
        "info": RISK_INFO,
        "date_range": date_range_display(r.first_date, r.end_date),
        "volatility": None if r.volatility is None else str(r.volatility),
        "volatility_display": pct_display(r.volatility, signed=False) if r.volatility is not None else "Not enough data",
        "max_drawdown": str(r.max_drawdown),
        "max_drawdown_display": pct_display(r.max_drawdown),
        "drawdown_dates_display": date_range_display(r.peak_date, r.trough_date).replace(" – ", " → ") if r.peak_date else None,
        "best_day": {"date_display": fd(r.best.date), "pct_display": pct_display(r.best.pct)},
        "worst_day": {"date_display": fd(r.worst.date), "pct_display": pct_display(r.worst.pct)},
        "up": r.up, "down": r.down, "flat": r.flat,
        "up_down_display": f"{r.up} up, {r.down} down, {r.flat} flat",
    }


def alerts_out(recs: Sequence[Record], t: Decimal) -> dict:
    """Days in the 30-day window whose |daily change| ≥ t (newest first)."""
    base = {"threshold": str(t), "threshold_display": threshold_display(t)}
    try:
        r = calc.threshold_days(recs, t)
    except calc.NotEnoughData:
        return {**base, "count": 0, "total_days": 0, "date_range": None, "days": [],
                "sentence": "Not enough NAV history yet.", "empty_message": "Not enough NAV history yet."}
    dr = date_range_display(r.first_date, r.end_date)
    return {
        **base,
        "count": r.k,
        "total_days": r.m,
        "date_range": dr,
        "sentence": f"{r.k} of {r.m} trading days moved {threshold_display(t)} or more",
        "empty_message": f"No day crossed {threshold_display(t)} in the last 30 days. Try a lower threshold.",
        "days": [day_out(c, t) for c in r.crossed],
    }


def window_series(recs: Sequence[Record], t: Decimal | None = None) -> list[dict]:
    """Every record in the 30-day window with its daily change (first may have none)."""
    win = calc.window_records(recs)
    changes = {c.date: c for c in calc.daily_changes(recs)}
    out = []
    for d, nav in win:
        c = changes.get(d)
        if c:
            out.append(day_out(c, t))
        else:
            out.append({"date": d.isoformat(), "date_display": fd(d), "nav": calc.fmt_exact(nav),
                        "nav_display": nav_display(nav), "prev_nav_display": None, "pct": None,
                        "pct_display": None, "direction": "flat", "crossed": False if t is not None else None})
    return out


# --------------------------------------------------------------------------- endpoints


def load_navs(store: VectorStore) -> dict[int, list[Record]]:
    """All stored NAVs for the 5 funds (exact metadata reads, never similarity)."""
    return {code: store.get_navs(code) for code in config.SCHEME_CODES}


def as_of(navs: Mapping[int, Sequence[Record]]) -> date | None:
    """Latest NAV date across the funds."""
    dates = [calc.sort_records(r)[-1][0] for r in navs.values() if r]
    return max(dates) if dates else None


# Snapshots are files that live for hours, so their freshness line must not say "tonight" or
# "tomorrow"; live API responses name the actual next run.
_LIVE_WORDING: ContextVar[bool] = ContextVar("live_wording", default=True)


@contextmanager
def snapshot_wording():
    """Within this block, freshness lines use wording that stays true however long a snapshot lives."""
    token = _LIVE_WORDING.set(False)
    try:
        yield
    finally:
        _LIVE_WORDING.reset(token)


def next_update_phrase(now: datetime | None = None) -> str:
    """When the next scheduled run is, from the current IST time: before 09:00 the catch-up run,
    before 23:30 tonight's main run, after that tomorrow's 09:00 catch-up."""
    t = (now or config.now_ist()).strftime("%H:%M")
    if t < config.CATCHUP_RUN_TIME:
        return f"this morning at {config.CATCHUP_RUN_TIME} IST"
    if t < config.DAILY_RUN_TIME:
        return f"tonight at {config.DAILY_RUN_TIME} IST"
    return f"tomorrow at {config.CATCHUP_RUN_TIME} IST"


def freshness(store: VectorStore, navs: Mapping[int, Sequence[Record]]) -> dict:
    """Latest NAV date, when it was saved, and whether data is stale (> 4 days old)."""
    latest = as_of(navs)
    saved = None
    if latest:
        saved = store.saved_at(latest.isoformat())
    saved_dt = datetime.fromisoformat(saved) if saved else None
    today = config.today_ist()
    stale = latest is None or (today - latest).days > config.STALE_DATA_DAYS
    return {
        "as_of": latest.isoformat() if latest else None,
        "as_of_display": fd(latest) if latest else None,
        "saved_at": saved,
        "saved_time_display": saved_dt.strftime("%H:%M") if saved_dt else None,
        "saved_display": f"{fd(saved_dt.date())}, {saved_dt:%H:%M} IST" if saved_dt else None,
        "stale": stale,
        "line": (f"NAV data may be out of date. Latest stored NAV: {fd(latest)}." if stale and latest else
                 (f"Latest NAVs: {fd(latest)}. Next update {next_update_phrase()}." if _LIVE_WORDING.get() else
                  f"Latest NAVs: {fd(latest)}. Updates run at {config.DAILY_RUN_TIME} and {config.CATCHUP_RUN_TIME} IST.") if latest else
                 "No NAV data yet."),
    }


def overview(store: VectorStore, threshold) -> dict:
    """GET /api/overview."""
    t = to_threshold(threshold)
    navs = load_navs(store)
    funds, moves, higher, crossings, with_30 = [], [], 0, 0, 0
    for code in config.SCHEME_CODES:
        recs = navs[code]
        changes = {str(n): safe_change(recs, n) for n in (1, 7, 30)}
        alerts = alerts_out(recs, t)
        c30 = changes["30"]
        if c30:
            with_30 += 1
            higher += 1 if c30["direction"] == "up" else 0
        crossings += alerts["count"]
        for day in alerts["days"]:
            moves.append({**day, "scheme_code": code, "short_name": config.FUNDS_BY_CODE[code]["short_name"],
                          "colour": config.FUND_COLOURS[code]})
        win = calc.window_records(recs)
        funds.append({
            "identity": identity(code, store),
            "latest": latest_out(recs),
            "changes": changes,
            "sparkline": [{"date": d.isoformat(), "nav": calc.fmt_exact(n)} for d, n in win],
            "sparkline_label": (f"30-day change {c30['pct_display']}" if c30 else "Not enough data"),
            "days_over_threshold": alerts["count"],
            "total_days": alerts["total_days"],
        })
    moves.sort(key=lambda m: (m["date"], -config.SCHEME_CODES.index(m["scheme_code"])), reverse=True)
    day_word = "day" if crossings == 1 else "days"
    summary = (f"{higher} of {with_30} funds are higher than 30 days ago. "
               f"{crossings} {day_word} crossed {threshold_display(t)} across all funds in the last 30 days.")
    return {
        "freshness": freshness(store, navs),
        "threshold": str(t),
        "threshold_display": threshold_display(t),
        "summary_sentence": summary,
        "funds": funds,
        "recent_moves": moves[:8],
        "recent_moves_empty": f"No day crossed {threshold_display(t)} in the last 30 days. Try a lower threshold.",
        "disclaimer": config.DISCLAIMER,
    }


def fund_detail(store: VectorStore, code: int, period: int, threshold) -> dict:
    """GET /api/funds/{code}."""
    t = to_threshold(threshold)
    recs = store.get_navs(code)
    win = calc.window_records(recs)
    return {
        "identity": identity(code, store),
        "freshness": freshness(store, {code: recs}),
        "latest": latest_out(recs),
        "period": period,
        "change": safe_change(recs, period),
        "changes": {str(n): safe_change(recs, n) for n in PERIODS},
        "series": window_series(recs, t),
        "date_range": date_range_display(win[0][0], win[-1][0]) if win else None,
        "risk": risk_out(recs),
        "alerts": alerts_out(recs, t),
        "ledger": list(reversed(window_series(recs, t))),
        "csv_filename": f"navwatch_{code}.csv",
        "empty_message": None if recs else responder.no_data_message(code),
        "disclaimer": config.DISCLAIMER,
    }


def compare(store: VectorStore, threshold) -> dict:
    """GET /api/compare: indexed series and the comparison table, in fund order."""
    t = to_threshold(threshold)
    navs = load_navs(store)
    funds, table, notes, firsts, lasts = [], [], [], [], []
    for code in config.SCHEME_CODES:
        recs = navs[code]
        series = calc.indexed_series(recs)
        enough = len(series) >= 2
        if enough:
            firsts.append(series[0].date)
            lasts.append(series[-1].date)
        else:
            notes.append(f"{config.FUNDS_BY_CODE[code]['short_name']} is left out: not enough data.")
        funds.append({
            "identity": identity(code, store),
            "included": enough,
            "points": [{"date": p.date.isoformat(), "date_display": fd(p.date), "indexed": str(p.indexed.quantize(Decimal("0.0001"))),
                        "indexed_display": calc.fmt_indexed(p.indexed), "nav_display": nav_display(p.nav)} for p in series] if enough else [],
            "change_30_display": (safe_change(recs, 30) or {}).get("pct_display"),
        })
        row = calc.compare_row(code, recs, t)
        table.append({
            "identity": identity(code, store),
            "latest_nav_display": nav_display(row.latest_nav) or "Not enough data",
            "latest_date_display": fd(row.latest_date) if row.latest_date else None,
            "change_7": change_out(row.change_7) if row.change_7 else None,
            "change_30": change_out(row.change_30) if row.change_30 else None,
            "volatility_display": (pct_display(row.risk.volatility, signed=False)
                                   if row.risk and row.risk.volatility is not None else "Not enough data"),
            "max_drawdown_display": pct_display(row.risk.max_drawdown) if row.risk else "Not enough data",
            "days_crossing": row.threshold.k if row.threshold else 0,
        })
    if len(set(lasts)) > 1:
        notes.append("Latest NAV dates differ between funds; each fund uses its own dates.")
    dr = date_range_display(min(firsts), max(lasts)) if firsts else None
    return {
        "date_range": dr,
        "first_date_display": fd(min(firsts)) if firsts else None,
        "caption": (f"Each fund rescaled to 100 on {fd(min(firsts))}. Date range: {dr}." if firsts else "No data yet."),
        "threshold_display": threshold_display(t),
        "funds": funds,
        "table": table,
        "notes": notes,
        "disclaimer": config.DISCLAIMER,
    }


def _block_out(block: responder.TextBlock) -> dict:
    """Split a text block into its sentence(s), date range and (for knowledge answers) source file."""
    lines = block.text.split("\n")
    rng = next((ln[len("Date range: "):] for ln in lines if ln.startswith("Date range: ")), None)
    source = next((ln[len("Source: "):] for ln in lines if ln.startswith("Source: ")), None)
    kept = [ln for ln in lines if not ln.startswith(("Date range: ", "Source: "))]
    sentence = "\n".join(kept).strip()
    return {"scheme_code": block.scheme_code, "sentence": ui(sentence), "date_range": rng, "source": source}


def ask_out(reply: responder.Reply, question: str) -> dict:
    """POST /api/ask response shape (also used for snapshot examples)."""
    return {
        "question": question,
        "kind": "refusal" if reply.refused else "answer",
        "question_type": None if reply.refused else reply.kind,
        "refusal_type": reply.kind if reply.refused else None,
        "scheme_codes": reply.scheme_codes,
        "blocks": [_block_out(b) for b in reply.blocks],
        "calculation": [{
            "fund": b.fund,
            "entries": [ui(line) for line in b.lines],
            "formula": ui(b.formula) if b.formula else None,
            "formula_latex": b.formula_latex,
            "rows": {"title": b.table.title, "columns": b.table.columns,
                     "rows": [[ui(cell) for cell in row] for row in b.table.rows]} if b.table else None,
        } for b in reply.calculation],
        "tables": [{"title": ui(tb.title), "columns": tb.columns, "rows": [[ui(c) for c in row] for row in tb.rows]}
                   for tb in reply.tables],
        "parser": reply.parser,
        "suggested_question": SUGGESTED_QUESTION if reply.refused else None,
        "text": reply.text,
        "disclaimer": config.DISCLAIMER,
    }


def ask(store: VectorStore, question: str, selected_code: int, threshold=config.DEFAULT_THRESHOLD) -> dict:
    """POST /api/ask: Flow B (answer.py) – guardrails, embedding selection, exact reads, templates."""
    reply = answering.answer(question, selected_code, to_threshold(threshold), store=store)
    return ask_out(reply, question)


def _run_type(job: str, run_at: datetime) -> str:
    """Classify a run: initial load, main (23:30), catch-up (09:00) or manual."""
    if job == "seed":
        return "Initial load"
    minutes = run_at.hour * 60 + run_at.minute
    if minutes >= 23 * 60 + 15 or minutes < 75:  # 23:15–01:15 (GitHub may start late)
        return "Main run"
    if 8 * 60 + 45 <= minutes < 10 * 60 + 30:
        return "Catch-up run"
    return "Manual run"


def _fund_status(row: dict) -> str:
    """'Added 1 entry', 'No new NAV' or 'Failed: timeout'."""
    if row["status"] == "ok":
        n = row["rows_added"]
        return f"Added {n} {'entry' if n == 1 else 'entries'}"
    if row["status"] == "no_new_data":
        return "No new NAV"
    msg = (row["message"] or "").lower()
    reason = ("timeout" if "timeout" in msg or "timed out" in msg else
              "connection error" if "connection" in msg else
              (re.search(r"http status \d+", msg).group(0) if re.search(r"http status \d+", msg) else "bad response"))
    return f"Failed: {reason}"


def status(store: VectorStore) -> dict:
    """GET /api/status: last 14 runs grouped by run, next runs and modes."""
    rows = store.run_entries()[:400]  # the run_log collection, newest first
    runs: dict[str, list[dict]] = {}
    for r in rows:
        runs.setdefault(r["run_at"], []).append(r)
    out = []
    for run_at in list(runs)[:14]:
        group = sorted(runs[run_at], key=lambda r: config.SCHEME_CODES.index(r["scheme_code"])
                       if r["scheme_code"] in config.SCHEME_CODES else 99)
        dt = datetime.fromisoformat(run_at)
        failed = sum(1 for r in group if r["status"] == "error")
        out.append({
            "run_at": run_at,
            "run_at_display": f"{fd(dt.date())}, {dt:%H:%M} IST",
            "run_type": _run_type(group[0]["job"], dt),
            "failed": failed,
            "funds": [{"scheme_code": r["scheme_code"], "short_name": config.FUNDS_BY_CODE.get(r["scheme_code"], {}).get("short_name", str(r["scheme_code"])),
                       "status": r["status"], "status_display": _fund_status(r)} for r in group],
        })
    return {
        "runs": out,
        "next_runs": f"Next runs: {config.DAILY_RUN_TIME} and {config.CATCHUP_RUN_TIME} IST",
        "ai_mode": "embedding",
        "ai_mode_display": "Question understanding: rule checks, then embedding similarity search (all-MiniLM-L6-v2)",
        "data_source": "Data source: AMFI via MFapi.in",
        "freshness": freshness(store, load_navs(store)),
    }


# --------------------------------------------------------------------------- snapshot


def threshold_lookup(recs: Sequence[Record]) -> dict:
    """Counts and crossing dates for every threshold 0.1–5.0 (step 0.1), from calculations.py."""
    out = {}
    for i in range(1, 51):
        t = Decimal(i) / 10
        try:
            r = calc.threshold_days(recs, t)
        except calc.NotEnoughData:
            out[f"{t:.1f}"] = {"count": 0, "total_days": 0, "dates": [], "sentence": "Not enough NAV history yet."}
            continue
        out[f"{t:.1f}"] = {
            "count": r.k, "total_days": r.m, "dates": sorted(c.date.isoformat() for c in r.crossed),
            "sentence": (f"{r.k} of {r.m} trading days moved {threshold_display(t)} or more between "
                         f"{date_range_display(r.first_date, r.end_date)}.").replace(" – ", " and ", 1),
        }
    return out


EXAMPLES = [
    ("How has HDFC Mid Cap changed this week?", 118989),
    ("Which days crossed 2% for HDFC Small Cap?", 130503),
    ("How volatile is HDFC Defence?", 151750),
]
REFUSAL_EXAMPLES = [
    ("Will HDFC Defence go up next week?", 151750),
    ("Should I buy HDFC Small Cap?", 130503),
    ("Who won the cricket match?", 118989),
]


def _snapshot(store: VectorStore) -> dict:
    """Everything the landing page needs, precomputed nightly (frontend spec section 12)."""
    navs = load_navs(store)
    fresh = freshness(store, navs)
    funds = []
    for code in config.SCHEME_CODES:
        recs = navs[code]
        win = calc.window_records(recs)
        c1, c30 = safe_change(recs, 1), safe_change(recs, 30)
        series = calc.indexed_series(recs)
        funds.append({
            **identity(code, store),
            "latest": {**(latest_out(recs) or {}), "change_display": c1["pct_display"] if c1 else None,
                       "direction": c1["direction"] if c1 else "flat"},
            "change_30": c30,
            "indexed_series": [{"date": p.date.isoformat(), "indexed": str(p.indexed.quantize(Decimal("0.0001"))),
                                "indexed_display": calc.fmt_indexed(p.indexed)} for p in series],
            "daily": [day_out(c) for c in calc.window_daily_changes(recs)],
            "threshold_lookup": threshold_lookup(recs),
            "date_range": date_range_display(win[0][0], win[-1][0]) if win else None,
        })
    cmp = compare(store, config.DEFAULT_THRESHOLD)
    return {
        "generated_at": config.now_ist().isoformat(timespec="seconds"),
        "as_of": fresh["as_of"],
        "freshness": fresh,
        "funds": funds,
        "compare": {"date_range": cmp["date_range"], "first_date_display": cmp["first_date_display"],
                    "caption": cmp["caption"], "funds": [{"scheme_code": f["identity"]["scheme_code"], "points": f["points"],
                                                          "change_30_display": f["change_30_display"]} for f in cmp["funds"]]},
        "examples": [ask_out(answering.answer(q, code, store=store), q) for q, code in EXAMPLES],
        "refusals": [ask_out(answering.answer(q, code, store=store), q) for q, code in REFUSAL_EXAMPLES],
        "disclaimer": config.DISCLAIMER,
    }


def _app_snapshot(store: VectorStore) -> dict:
    """The app pages' API responses at the default threshold, for when the server is asleep (frontend spec 7.7).

    Fetched by the browser only while the API is waking or unreachable, so it never weighs on the landing page.
    """
    t = config.DEFAULT_THRESHOLD
    return {
        "generated_at": config.now_ist().isoformat(timespec="seconds"),
        "threshold": str(t),
        "overview": overview(store, t),
        "funds": {str(code): fund_detail(store, code, 7, t) for code in config.SCHEME_CODES},
        "compare": compare(store, t),
        "status": status(store),
    }


def snapshot(store: VectorStore) -> dict:
    """Everything the landing page needs (see _snapshot), with snapshot-safe freshness wording."""
    with snapshot_wording():
        return _snapshot(store)


def app_snapshot(store: VectorStore) -> dict:
    """The app pages' fallback responses (see _app_snapshot), with snapshot-safe freshness wording."""
    with snapshot_wording():
        return _app_snapshot(store)
