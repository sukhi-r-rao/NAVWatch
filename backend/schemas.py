"""Pydantic response models for the NAVWatch API (frontend spec section 12).

These are the single source of truth for API types; `python -m backend.gen_types`
exports them to frontend/src/lib/api-types.ts.
"""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Direction = Literal["up", "down", "flat"]


class Identity(BaseModel):
    scheme_code: int
    short_name: str
    official_name: str
    category: str
    colour: str
    groww_url: str


class Freshness(BaseModel):
    as_of: Optional[str]
    as_of_display: Optional[str]
    saved_at: Optional[str]
    saved_time_display: Optional[str]
    saved_display: Optional[str]
    stale: bool
    line: str


class Latest(BaseModel):
    date: str
    date_display: str
    nav: str
    nav_display: str


class Change(BaseModel):
    period: int
    pct: str
    pct_display: str
    change_display: str
    direction: Direction
    start_date: str
    start_date_display: str
    start_nav_display: str
    end_date: str
    end_date_display: str
    end_nav_display: str
    partial: bool
    date_range: str


class Day(BaseModel):
    date: str
    date_display: str
    nav: str
    nav_display: str
    prev_nav_display: Optional[str]
    pct: Optional[str]
    pct_display: Optional[str]
    direction: Direction
    crossed: Optional[bool]


class MoveDay(Day):
    scheme_code: int
    short_name: str
    colour: str


class SparkPoint(BaseModel):
    date: str
    nav: str


class OverviewFund(BaseModel):
    identity: Identity
    latest: Optional[Latest]
    changes: dict[str, Optional[Change]]
    sparkline: list[SparkPoint]
    sparkline_label: str
    days_over_threshold: int
    total_days: int


class Overview(BaseModel):
    freshness: Freshness
    threshold: str
    threshold_display: str
    summary_sentence: str
    funds: list[OverviewFund]
    recent_moves: list[MoveDay]
    recent_moves_empty: str
    disclaimer: str


class DayFigure(BaseModel):
    date_display: str
    pct_display: str


class Risk(BaseModel):
    enough_data: bool
    label: str
    info: dict[str, str]
    date_range: Optional[str]
    volatility: Optional[str] = None
    volatility_display: str
    max_drawdown: Optional[str] = None
    max_drawdown_display: str
    drawdown_dates_display: Optional[str]
    best_day: Optional[DayFigure]
    worst_day: Optional[DayFigure]
    up: int
    down: int
    flat: int
    up_down_display: str


class Alerts(BaseModel):
    threshold: str
    threshold_display: str
    count: int
    total_days: int
    date_range: Optional[str]
    sentence: str
    empty_message: str
    days: list[Day]


class FundDetail(BaseModel):
    identity: Identity
    freshness: Freshness
    latest: Optional[Latest]
    period: int
    change: Optional[Change]
    changes: dict[str, Optional[Change]]
    series: list[Day]
    date_range: Optional[str]
    risk: Risk
    alerts: Alerts
    ledger: list[Day]
    csv_filename: str
    empty_message: Optional[str]
    disclaimer: str


class ComparePoint(BaseModel):
    date: str
    date_display: str
    indexed: str
    indexed_display: str
    nav_display: str


class CompareFund(BaseModel):
    identity: Identity
    included: bool
    points: list[ComparePoint]
    change_30_display: Optional[str]


class CompareRow(BaseModel):
    identity: Identity
    latest_nav_display: str
    latest_date_display: Optional[str]
    change_7: Optional[Change]
    change_30: Optional[Change]
    volatility_display: str
    max_drawdown_display: str
    days_crossing: int


class Compare(BaseModel):
    date_range: Optional[str]
    first_date_display: Optional[str]
    caption: str
    threshold_display: str
    funds: list[CompareFund]
    table: list[CompareRow]
    notes: list[str]
    disclaimer: str


class AskRequest(BaseModel):
    question: str = Field(max_length=300)
    selected_scheme_code: int = 118989
    threshold: float = 1.0


class AnswerBlock(BaseModel):
    scheme_code: Optional[int]
    sentence: str
    date_range: Optional[str]
    source: Optional[str] = None   # knowledge answers: the file the text came from, e.g. "glossary.md"


class CalcTable(BaseModel):
    title: str
    columns: list[str]
    rows: list[list[str]]


class Calculation(BaseModel):
    fund: str
    entries: list[str]
    formula: Optional[str]            # plain text with real values, e.g. "(231.5950 − 232.0140) ÷ 232.0140 × 100 = −0.1806%"
    formula_latex: Optional[str]
    rows: Optional[CalcTable]


class AskResponse(BaseModel):
    """The reply object of v2 section 11 (plus the fields the frontend already uses)."""

    question: str
    kind: Literal["answer", "refusal"]
    # change | latest_nav | threshold | risk | compare | knowledge; null for refusals
    question_type: Optional[Literal["change", "latest_nav", "threshold", "risk", "compare", "knowledge"]]
    # empty | prediction | advice | off_topic | period_too_long | bad_threshold; null for answers
    refusal_type: Optional[str]
    scheme_codes: list[int]
    blocks: list[AnswerBlock]
    calculation: list[Calculation]
    tables: list[CalcTable]
    parser: Literal["rule", "embedding"]
    suggested_question: Optional[str]
    text: str
    disclaimer: str


class RunFund(BaseModel):
    scheme_code: int
    short_name: str
    status: str
    status_display: str


class Run(BaseModel):
    run_at: str
    run_at_display: str
    run_type: str
    failed: int
    funds: list[RunFund]


class Status(BaseModel):
    runs: list[Run]
    next_runs: str
    ai_mode: str
    ai_mode_display: str
    data_source: str
    freshness: Freshness


class Health(BaseModel):
    status: Literal["ok"]


class ErrorDetail(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorDetail
