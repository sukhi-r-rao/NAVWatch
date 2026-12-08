"""Reply builder (sections 10.3 and 12): fixed templates + "Show calculation" panels.

Every number comes from calculations.py (G1). Every reply passes through
guardrails.finalise_reply(), which enforces the date range (G2) and adds the disclaimer (G4).
"""

from __future__ import annotations

import csv
import io
from dataclasses import asdict, dataclass, field
from datetime import date
from decimal import Decimal
from typing import Mapping, Sequence

from . import calculations as calc
from . import config, guardrails
from . import questions as qp

Record = tuple[date, Decimal]
fd, fp, fn, fr, fx = calc.fmt_date, calc.fmt_pct, calc.fmt_nav, calc.fmt_rupee_change, calc.fmt_exact

DAILY_COLUMNS = ["Date", "NAV", "Previous NAV", "Daily change %", "Direction"]


@dataclass
class Table:
    """A simple table: title, column names and rows of display strings."""

    title: str
    columns: list[str]
    rows: list[list[str]]


@dataclass
class CalcBlock:
    """One fund's part of the "Show calculation" panel."""

    fund: str
    lines: list[str]
    table: Table | None = None
    formula_latex: str | None = None
    formula: str | None = None  # the same formula as plain text with real values (v2 section 11)


@dataclass
class TextBlock:
    """One block of the reply text (one per fund, or one for a comparison)."""

    scheme_code: int | None
    text: str


@dataclass
class Reply:
    """A finished chat reply: text (with disclaimer), tables and calculation panel."""

    text: str
    kind: str
    scheme_codes: list[int] = field(default_factory=list)
    tables: list[Table] = field(default_factory=list)
    calculation: list[CalcBlock] = field(default_factory=list)
    parser: str = "rules"
    blocks: list[TextBlock] = field(default_factory=list)
    refused: bool = False

    @property
    def has_numbers(self) -> bool:
        """True when the reply shows NAVs or percentages."""
        return bool(self.calculation)

    def to_dict(self) -> dict:
        """JSON-friendly form for an API."""
        return asdict(self)


def short(code: int) -> str:
    """Short display name of a fund."""
    return config.FUNDS_BY_CODE[code]["short_name"]


def q4(value: Decimal) -> str:
    """A NAV with 4 decimals and no ₹, for formulas: 231.5950."""
    return f"{value.quantize(Decimal('0.0001'), rounding='ROUND_HALF_UP'):,.4f}"


def change_formula(end: Decimal, start: Decimal, pct: Decimal) -> str:
    """(231.5950 − 232.0140) ÷ 232.0140 × 100 = −0.1806%"""
    return f"({q4(end)} − {q4(start)}) ÷ {q4(start)} × 100 = {pct4(pct)}"


def pct4(value: Decimal) -> str:
    """Percentage with 4 decimals for formulas (e.g. 1.4312%)."""
    return f"{value.quantize(Decimal('0.0001'), rounding='ROUND_HALF_UP')}%"


def no_data_message(code: int) -> str:
    """Empty-state message for a fund with no stored NAVs."""
    return (f"No NAV data yet for {short(code)}. Check your internet connection and click "
            f"\"Fetch latest NAV now\".")


def not_enough_message(code: int) -> str:
    """Message for a fund with fewer than 2 records."""
    return f"Not enough NAV history yet for {short(code)} to calculate a change."


def daily_row(c: calc.DailyChange) -> list[str]:
    """One row of a daily-change table."""
    return [fd(c.date), fn(c.nav), fn(c.prev_nav), fp(c.pct), c.direction]


# --------------------------------------------------------------------------- per-type blocks


def change_block(code: int, recs: Sequence[Record], n: int) -> tuple[str, CalcBlock | None]:
    """Change template for one fund, plus its calculation block."""
    if not recs:
        return no_data_message(code), None
    try:
        r = calc.change_over_period(recs, n)
    except calc.NotEnoughData:
        return not_enough_message(code), None
    verb = "did not change" if r.change == 0 else "went up" if r.change > 0 else "went down"
    amount = "" if r.change == 0 else f" by {fp(r.pct)} ({fr(r.change)})"
    lines = [f"{short(code)}: NAV {verb}{amount}.",
             f"From {fn(r.start_nav)} on {fd(r.start_date)} to {fn(r.end_nav)} on {fd(r.end_date)}."]
    if r.partial:
        lines.append(f"Note: data is only available from {fd(r.start_date)}, so this covers a shorter "
                     f"period than you asked for.")
    lines.append(f"Date range: {fd(r.start_date)} – {fd(r.end_date)}")
    if n == 1:
        how = "1-day change: latest stored record compared with the stored record just before it."
    else:
        how = (f"{n}-day change: target start = {fd(r.end_date)} − {n} days = {fd(r.target_start)}; "
               + ("no stored record on or before it, so the earliest stored record is used (partial)."
                  if r.partial else "start = latest stored record on or before the target."))
    block = CalcBlock(short(code), [
        f"Fund: {short(code)} (scheme {code})",
        how,
        f"Start record: {fd(r.start_date)}, NAV {fx(r.start_nav)}",
        f"End record: {fd(r.end_date)}, NAV {fx(r.end_nav)}",
        f"Change = {fx(r.end_nav)} − {fx(r.start_nav)} = {fx(r.change)}",
        f"Change % = ({fx(r.end_nav)} − {fx(r.start_nav)}) ÷ {fx(r.start_nav)} × 100 = {pct4(r.pct)}",
    ], formula_latex=change_latex(r.end_nav, r.start_nav, r.pct),
        formula=change_formula(r.end_nav, r.start_nav, r.pct))
    return "\n".join(lines), block


def change_latex(end: Decimal, start: Decimal, pct: Decimal) -> str:
    """KaTeX source for (end − start) ÷ start × 100 = pct% with real values."""
    return (rf"\frac{{{fx(end)} - {fx(start)}}}{{{fx(start)}}} \times 100 = "
            rf"{pct4(pct).replace('%', '')}\%")


def latest_block(code: int, recs: Sequence[Record]) -> tuple[str, CalcBlock | None]:
    """Latest NAV template for one fund."""
    if not recs:
        return no_data_message(code), None
    d, nav = calc.sort_records(recs)[-1]
    text = f"{short(code)}: latest NAV is {fn(nav)} on {fd(d)}.\nDate range: {fd(d)}"
    return text, CalcBlock(short(code), [f"Fund: {short(code)} (scheme {code})",
                                         f"Latest stored record: {fd(d)}, NAV {fx(nav)} (exact value from MFapi.in)"])


def threshold_block(code: int, recs: Sequence[Record], t: Decimal) -> tuple[str, CalcBlock | None, Table | None]:
    """Threshold template for one fund, plus the table of crossing days."""
    if not recs:
        return no_data_message(code), None, None
    try:
        r = calc.threshold_days(recs, t)
    except calc.NotEnoughData:
        return not_enough_message(code), None, None
    t_txt = fp(t, signed=False)
    dr = f"Date range: {fd(r.first_date)} – {fd(r.end_date)}"
    table = None
    if r.crossed:
        text = f"{short(code)}: {r.k} of {r.m} trading days moved by ±{t_txt} or more.\n{dr}"
        table = Table(f"{short(code)}: days that moved by ±{t_txt} or more ({dr})", DAILY_COLUMNS,
                      [daily_row(c) for c in r.crossed])
    else:
        b = r.biggest
        text = (f"{short(code)}: no day moved by ±{t_txt} or more. Biggest move was {fp(b.pct)} on {fd(b.date)}.\n{dr}")
    block = CalcBlock(short(code), [
        f"Fund: {short(code)} (scheme {code})",
        f"Window: {fd(r.first_date)} – {fd(r.end_date)} (end date − 30 days to end date)",
        "Daily change % = (NAV − previous stored NAV) ÷ previous stored NAV × 100",
        f"Rule: a day crosses when |daily change %| ≥ {t} (unrounded value)",
        f"Result: {r.k} of {r.m} trading days crossed",
    ], Table("Daily changes used", DAILY_COLUMNS + ["Crossed"],
             [daily_row(c) + ["Yes" if abs(c.pct) >= r.threshold else "No"] for c in reversed(r.considered)]),
        formula_latex=(r"\left|\frac{\mathrm{NAV}_i - \mathrm{NAV}_{i-1}}{\mathrm{NAV}_{i-1}} \times 100\right| "
                       rf"\geq {r.threshold}"),
        formula=f"|(NAV − previous NAV) ÷ previous NAV × 100| ≥ {r.threshold}%: {r.k} of {r.m} days crossed")
    return text, block, table


def risk_block(code: int, recs: Sequence[Record]) -> tuple[str, CalcBlock | None]:
    """Risk template (past 30 days) for one fund."""
    if not recs:
        return no_data_message(code), None
    try:
        r = calc.risk_metrics(recs)
    except calc.NotEnoughData:
        return f"{short(code)}, past 30 days: Not enough data.", None
    vol = fp(r.volatility, signed=False) if r.volatility is not None else "Not enough data"
    if r.peak_date:
        dd = f"{fp(r.max_drawdown)} ({fd(r.peak_date)} → {fd(r.trough_date)})"
    else:
        dd = fp(r.max_drawdown)
    # Fixed text (v2 section 13), word for word.
    text = (f"{short(code)}, past 30 days: volatility {vol}. Max drawdown {dd}. "
            f"Best day {fp(r.best.pct)} on {fd(r.best.date)}, worst day {fp(r.worst.pct)} on {fd(r.worst.date)}. "
            f"{r.up} up, {r.down} down, {r.flat} flat days.\n"
            f"Date range: {fd(r.first_date)} – {fd(r.end_date)}")
    lines = [f"Fund: {short(code)} (scheme {code})",
             f"Window: {fd(r.first_date)} – {fd(r.end_date)}; n = {len(r.changes)} daily changes"]
    if r.volatility is not None:
        lines.append(f"Volatility = √( Σ(xᵢ − x̄)² ÷ (n − 1) ) with x̄ = {pct4(r.mean)}, n = {len(r.changes)} "
                     f"→ {pct4(r.volatility)}")
    if r.peak_date:
        lines.append(f"Max drawdown = ({fx(r.trough_nav)} − {fx(r.peak_nav)}) ÷ {fx(r.peak_nav)} × 100 = "
                     f"{pct4(r.max_drawdown)} (peak {fd(r.peak_date)}, low {fd(r.trough_date)})")
    else:
        lines.append("Max drawdown = 0.00% (the NAV never fell below an earlier peak)")
    lines.append(f"Best day = largest daily change ({fd(r.best.date)}: ({fx(r.best.nav)} − {fx(r.best.prev_nav)}) "
                 f"÷ {fx(r.best.prev_nav)} × 100 = {pct4(r.best.pct)})")
    lines.append(f"Worst day = smallest daily change ({fd(r.worst.date)}: ({fx(r.worst.nav)} − "
                 f"{fx(r.worst.prev_nav)}) ÷ {fx(r.worst.prev_nav)} × 100 = {pct4(r.worst.pct)})")
    table = Table("Daily changes used", DAILY_COLUMNS, [daily_row(c) for c in reversed(r.changes)])
    latex = None
    if r.volatility is not None:
        latex = (rf"\sqrt{{\frac{{\sum_{{i=1}}^{{{len(r.changes)}}} (x_i - \bar{{x}})^2}}{{{len(r.changes)} - 1}}}}"
                 rf" = {pct4(r.volatility).replace('%', '')}\%")
    formula = (f"volatility = √( Σ(xᵢ − x̄)² ÷ (n − 1) ), n = {len(r.changes)} → {pct4(r.volatility)}"
               if r.volatility is not None else None)
    return text, CalcBlock(short(code), lines, table, latex, formula)


def compare_text(codes: Sequence[int], navs: Mapping[int, Sequence[Record]], n: int) -> tuple[str, list[CalcBlock]]:
    """Compare template: one line, funds in section 4 order (never ranked)."""
    parts, blocks, starts, ends, results = [], [], [], [], []
    for code in codes:
        recs = navs.get(code) or []
        try:
            r = calc.change_over_period(recs, n)
        except calc.NotEnoughData:
            parts.append(f"{short(code)}: not enough data")
            continue
        results.append(r)
        parts.append(f"{short(code)}: {fp(r.pct)}")
        starts.append(r.start_date)
        ends.append(r.end_date)
        blocks.append(CalcBlock(short(code), [
            f"Fund: {short(code)} (scheme {code}), {n}-day change",
            f"Start record: {fd(r.start_date)}, NAV {fx(r.start_nav)}" + (" (partial)" if r.partial else ""),
            f"End record: {fd(r.end_date)}, NAV {fx(r.end_nav)}",
            f"Change % = ({fx(r.end_nav)} − {fx(r.start_nav)}) ÷ {fx(r.start_nav)} × 100 = {pct4(r.pct)}",
        ], formula_latex=change_latex(r.end_nav, r.start_nav, r.pct),
            formula=change_formula(r.end_nav, r.start_nav, r.pct)))
    lines = list(parts)  # one line per fund, in the fixed fund order (never ranked)
    if results:
        if len({r.end_date for r in results}) > 1 or len({r.start_date for r in results}) > 1:
            lines.append("Note: latest NAV dates differ between funds; each fund uses its own dates.")
        if any(r.partial for r in results):
            lines.append("Note: some funds have less history than the period asked for; they use their earliest stored NAV.")
        lines.append(f"Date range: {fd(min(starts))} – {fd(max(ends))}")
    return "\n".join(lines), blocks


# --------------------------------------------------------------------------- entry point


NO_RANKING_NOTE = "NAVWatch doesn't rank funds, so here are their figures side by side."


REFUSALS = {
    qp.EMPTY: guardrails.EMPTY_INPUT,
    qp.PREDICTION: guardrails.PREDICTION_REFUSAL,
    qp.ADVICE: guardrails.ADVICE_REFUSAL,
    qp.OFF_TOPIC: guardrails.OFF_TOPIC_REFUSAL,
    qp.PERIOD_TOO_LONG: guardrails.PERIOD_TOO_LONG,
    qp.BAD_THRESHOLD: guardrails.BAD_THRESHOLD,
}


def build_reply(parsed: qp.ParsedQuery, navs: Mapping[int, Sequence[Record]], sidebar_threshold) -> Reply:
    """Turn parsed labels + stored NAVs into a finished reply."""
    if parsed.kind in REFUSALS:
        msg = REFUSALS[parsed.kind]
        return Reply(guardrails.finalise_reply(msg), parsed.kind, parser=parsed.source,
                     blocks=[TextBlock(None, msg)], refused=True)

    texts: list[str] = []
    text_blocks: list[TextBlock] = []
    blocks: list[CalcBlock] = []
    tables: list[Table] = []
    codes = parsed.scheme_codes
    if parsed.kind == qp.COMPARE:
        text, blocks = compare_text(codes, navs, parsed.period_days or qp.DEFAULT_PERIOD)
        texts.append(text)
        text_blocks.append(TextBlock(None, text))
    else:
        threshold = parsed.threshold if parsed.threshold is not None else Decimal(str(sidebar_threshold))
        for code in codes:
            recs = navs.get(code) or []
            if parsed.kind == qp.CHANGE:
                text, block = change_block(code, recs, parsed.period_days or qp.DEFAULT_PERIOD)
            elif parsed.kind == qp.LATEST:
                text, block = latest_block(code, recs)
            elif parsed.kind == qp.RISK:
                text, block = risk_block(code, recs)
            elif parsed.kind == qp.THRESHOLD:
                text, block, table = threshold_block(code, recs, threshold)
                if table:
                    tables.append(table)
            else:  # pragma: no cover - kinds are validated by the parser
                text, block = guardrails.OFF_TOPIC_REFUSAL, None
            texts.append(text)
            text_blocks.append(TextBlock(code, text))
            if block:
                blocks.append(block)
    if parsed.ranking:
        texts.insert(0, NO_RANKING_NOTE)
        text_blocks.insert(0, TextBlock(None, NO_RANKING_NOTE))
    body = "\n\n".join(texts)
    return Reply(guardrails.finalise_reply(body), parsed.kind, list(codes), tables, blocks, parsed.source,
                 text_blocks)


def fund_csv(records: Sequence[Record]) -> str:
    """CSV of stored NAVs with columns nav_date,nav,daily_change_pct (exact values)."""
    recs = calc.sort_records(records)
    changes = {c.date: c.pct for c in calc.daily_changes(recs)}
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["nav_date", "nav", "daily_change_pct"])
    for d, nav in recs:
        pct = changes.get(d)
        w.writerow([d.isoformat(), fx(nav),
                    "" if pct is None else str(pct.quantize(Decimal("0.000001"), rounding="ROUND_HALF_UP"))])
    return buf.getvalue()
