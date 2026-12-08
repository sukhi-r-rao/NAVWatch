"""NAVWatch FastAPI app (frontend spec section 12).

Run locally:  uvicorn backend.api:app --reload --port 8000
It only reads the database and calls the navwatch package; it never writes.
"""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from typing import Iterator

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from starlette.exceptions import HTTPException as StarletteHTTPException

from navwatch import config, db, responder, views

from . import schemas

log = config.get_logger("navwatch.api")

ALLOWED_ORIGINS = ["http://localhost:3000"] + [
    o.strip() for o in os.environ.get("NAVWATCH_FRONTEND_ORIGIN", "").split(",") if o.strip()
]
TOO_MANY = "Too many questions at once. Wait a minute and try again."

limiter = Limiter(key_func=get_remote_address)
app = FastAPI(title="NAVWatch API", version="1.0.0", docs_url="/api/docs", openapi_url="/api/openapi.json")
app.state.limiter = limiter
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type"])


class ApiError(Exception):
    """An error returned in the single {"error": {code, message}} shape."""

    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def error_response(status: int, code: str, message: str) -> JSONResponse:
    """Build the single error shape."""
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}})


@app.exception_handler(ApiError)
async def _api_error(_: Request, exc: ApiError):
    return error_response(exc.status, exc.code, exc.message)


@app.exception_handler(RateLimitExceeded)
async def _rate_limited(_: Request, __: RateLimitExceeded):
    return error_response(429, "rate_limited", TOO_MANY)


@app.exception_handler(RequestValidationError)
async def _invalid(_: Request, exc: RequestValidationError):
    return error_response(422, "invalid_request", "The request was not valid. Check the values and try again.")


@app.exception_handler(StarletteHTTPException)
async def _http(_: Request, exc: StarletteHTTPException):
    code = "not_found" if exc.status_code == 404 else "http_error"
    msg = "This address isn't part of the NAVWatch API." if exc.status_code == 404 else str(exc.detail)
    return error_response(exc.status_code, code, msg)


@app.exception_handler(Exception)
async def _unexpected(_: Request, exc: Exception):
    log.exception("unexpected API error: %s", exc)
    return error_response(500, "server_error", "Something went wrong on the data server. Please try again.")


@contextmanager
def read_db() -> Iterator[sqlite3.Connection]:
    """Open the database read-only; 503 if it does not exist yet."""
    path = config.db_path()
    if not path.exists():
        raise ApiError(503, "no_data", "No NAV data yet. The database has not been created.")
    conn = db.connect(path, read_only=True)
    try:
        yield conn
    finally:
        conn.close()


def check_fund(code: int) -> None:
    """404 in the spec's wording for an unknown scheme code."""
    if code not in config.FUNDS_BY_CODE:
        raise ApiError(404, "fund_not_found", f"NAVWatch tracks 5 funds, and {code} isn't one of them.")


Threshold = Query(config.DEFAULT_THRESHOLD, ge=config.THRESHOLD_MIN, le=config.THRESHOLD_MAX)


@app.get("/api/health", response_model=schemas.Health)
def health():
    """Cheap endpoint used to wake the server."""
    return {"status": "ok"}


@app.get("/api/overview", response_model=schemas.Overview)
def overview(threshold: float = Threshold):
    with read_db() as conn:
        return views.overview(conn, threshold)


@app.get("/api/funds/{scheme_code}", response_model=schemas.FundDetail)
def fund(scheme_code: int, period: int = Query(7), threshold: float = Threshold):
    check_fund(scheme_code)
    if period not in views.PERIODS:
        raise ApiError(422, "invalid_period", "Period must be 1, 7, 14 or 30 days.")
    with read_db() as conn:
        return views.fund_detail(conn, scheme_code, period, threshold)


@app.get("/api/funds/{scheme_code}/csv")
def fund_csv(scheme_code: int):
    check_fund(scheme_code)
    with read_db() as conn:
        text = responder.fund_csv(db.get_navs(conn, scheme_code))
    return Response(text, media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="navwatch_{scheme_code}.csv"'})


@app.get("/api/compare", response_model=schemas.Compare)
def compare(threshold: float = Threshold):
    with read_db() as conn:
        return views.compare(conn, threshold)


@app.post("/api/ask", response_model=schemas.AskResponse)
@limiter.limit("20/minute")
def ask(request: Request, body: schemas.AskRequest):
    check_fund(body.selected_scheme_code)
    with read_db() as conn:
        return views.ask(conn, body.question, body.selected_scheme_code, body.threshold)


_snapshot_cache: dict[str, object] = {"key": None, "data": None}


@app.get("/api/snapshot")
def snapshot():
    """The landing page's data, built live from the database (same shape as snapshot.json).

    The page renders from the bundled file first, then swaps in this if it is newer. Cached
    until the database file changes, so repeated visits cost nothing.
    """
    path = config.db_path()
    key = (str(path), path.stat().st_mtime_ns) if path.exists() else None
    if key is None or _snapshot_cache["key"] != key:
        with read_db() as conn:
            _snapshot_cache["data"] = views.snapshot(conn)
        _snapshot_cache["key"] = key
    return _snapshot_cache["data"]


@app.get("/api/status", response_model=schemas.Status)
def status():
    with read_db() as conn:
        return views.status(conn)
