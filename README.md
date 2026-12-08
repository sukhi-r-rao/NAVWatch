# NAVWatch – Daily NAV Tracker

> **Live site:** https://navwatch-tracker.vercel.app · **API:** https://navwatch-api.onrender.com
> (the free API sleeps when idle; its health check is at `/api/health`)

NAVWatch tracks the daily NAV (Net Asset Value, the price of one unit) of 5 HDFC Mutual Fund
schemes. It keeps a 30-day ledger of the official NAVs, adds each new NAV automatically every
night, and answers plain-English questions about how a fund's NAV has **already** changed – with
the dates and the working behind every number.

All data goes through a pipeline – **Load → Clean → Chunk → Embed → ChromaDB vector database** –
and there is no SQL database anywhere in the project.

It never predicts future NAVs, never gives buy/sell advice, always shows the date range and always
shows the disclaimer: *Past performance doesn't guarantee future returns.*

More detail: [problem statement](docs/problem_statement.md) · [architecture](docs/architecture.md) ·
[implementation](docs/implementation.md) · [edge cases](docs/edge_cases.md)

## The 5 datasets

| # | Fund | Scheme code | Names users may type | Data (MFapi.in) | Reference page |
|---|------|-------------|----------------------|-----------------|----------------|
| 1 | HDFC Defence Fund – Direct Plan – Growth | 151750 | defence, defense | https://api.mfapi.in/mf/151750 | [Groww](https://groww.in/mutual-funds/hdfc-defence-fund-direct-growth) |
| 2 | HDFC Flexi Cap Fund – Direct Plan – Growth (formerly HDFC Equity Fund) | 118955 | flexi cap, flexicap, equity fund | https://api.mfapi.in/mf/118955 | [Groww](https://groww.in/mutual-funds/hdfc-equity-fund-direct-growth) |
| 3 | HDFC Mid Cap Fund – Direct Plan – Growth | 118989 | mid cap, midcap | https://api.mfapi.in/mf/118989 | [Groww](https://groww.in/mutual-funds/hdfc-mid-cap-fund-direct-growth) |
| 4 | HDFC Short Term Fund – Direct Plan – Growth | 119016 | short term, debt | https://api.mfapi.in/mf/119016 | [Groww](https://groww.in/mutual-funds/hdfc-short-term-fund-direct-plan-growth) |
| 5 | HDFC Small Cap Fund – Direct Plan – Growth | 130503 | small cap, smallcap | https://api.mfapi.in/mf/130503 | [Groww](https://groww.in/mutual-funds/hdfc-small-cap-fund-direct-growth) |

Groww pages only identify the funds; the app never reads data from Groww. MFapi.in serves the
official AMFI NAVs. NAVs are published on business days only, so 30 calendar days hold about
20–22 NAVs. That is normal, not missing data.

## How it works: Load → Clean → Chunk → Embed → Vector DB → Retrieve → Calculate → Answer

```
Flow A – getting data in (first load, then every night)
  MFapi.in ─► 1 Load ─► 2 Clean ─► 3 Chunk ─► 4 Embed ─► 5 Store in ChromaDB (data/chroma)

Flow B – answering a question
  question ─► rule guardrails ─► embed ─► search "intents" ─► fund, period, threshold
           ─► exact metadata read of NAVs ─► Decimal maths ─► fixed template ─► API ─► website
```

1. **Load** (`navwatch/loader.py`). For each fund, `GET https://api.mfapi.in/mf/{code}` returns the
   full NAV history. Every call has a 15-second timeout; a timeout, connection error or non-200
   status is retried 3 more times after 5, 15 and 45 seconds. A broken response (bad JSON, status
   not `SUCCESS`, no data) is rejected at once. One fund failing never stops the others.

2. **Clean** (`navwatch/cleaner.py`). The rows go into a pandas table. Dates (`dd-mm-yyyy`) are
   parsed; NAVs are converted with `Decimal(str(value))` – never `float`, so money stays exact.
   Rows with bad dates, empty / non-numeric / zero / negative NAVs, or duplicate dates are dropped
   and logged. The rows are sorted oldest first and windowed: on the first load, the last 30
   calendar days plus the one NAV just before them (the *anchor*, so the first day has a change);
   at night, only dates after the latest stored one. Each row then gets its daily change against
   the previous business day (Monday is compared with Friday; weekends simply have no row).

3. **Chunk** (`navwatch/chunker.py`). Each piece of data becomes a *chunk*: a short text, plus
   metadata holding the exact values, plus a stable id so re-running never creates duplicates.
   There are four kinds:
   - **daily records** – one per fund per date, e.g. id `118989_20261204`, text "HDFC Mid Cap
     (118989) NAV on 04 Dec 2026 was ₹231.5950, +0.18% from the previous NAV on 03 Dec 2026.",
     and the exact NAV `"231.59500"` stored as text in the metadata;
   - **weekly windows** – one per fund per Monday–Sunday week (`118989_W202649`);
   - **knowledge** – paragraphs from `knowledge/*.md` (a glossary, how numbers are worked out, and
     one page per fund), split into pieces of at most 400 characters with ~50 characters of overlap;
   - **intent examples** – 8–10 example questions for each kind of question (change, latest NAV,
     threshold, risk, compare, knowledge, prediction, advice, off-topic) in `navwatch/intents.py`.

4. **Embed** (`navwatch/embedder.py`). Each chunk's text is turned into 384 numbers that capture its
   meaning, using the free **all-MiniLM-L6-v2** model run locally with ONNX Runtime (the copy that
   ships with ChromaDB – no PyTorch, about 80 MB, downloaded once). Texts with similar meaning get
   similar numbers. This is used only for meaning, never to produce or change a NAV.

5. **Vector database** (`navwatch/vectordb.py`). Everything is stored in ChromaDB in `data/chroma/`,
   in four collections: `nav_records` (daily + weekly chunks), `knowledge`, `intents`, and
   `run_log` (one entry per update run per fund, shown on the Status page). Unchanged chunks are
   skipped, so loading again adds nothing.

6. **Retrieve** (`navwatch/answer.py`). A question is handled in a fixed order:
   1. empty → "Please type a question about one of the tracked funds.";
   2. prediction or advice words (checked by rules, *before* any AI step) → the fixed refusal;
   3. the question is embedded and compared with the intent examples to find its type; too far
      from every example (similarity below 0.45) → off-topic refusal;
   4. the fund: a fund name in the question, "all funds", the closest fund page, or else the fund
      selected on screen;
   5. the period ("this week" → 7 days, "last 10 days" → 10, … up to 30) and threshold ("2%").

   **The key rule:** a vector database finds things that are *similar*, but NAVs must be *exact*.
   So numbers are never fetched by similarity. The NAVs needed are read with an exact metadata
   filter (fund + date range) through one function, `get_daily_records()`. Similarity search is
   used only to understand the question and to find explanation text.

7. **Calculate** (`navwatch/calculations.py`). All maths is done in `Decimal` by pure functions:
   change over a period, daily changes, days over the alert threshold (using the unrounded value),
   volatility, max drawdown, best and worst day, and indexed values (each fund rescaled to 100).

8. **Answer** (`navwatch/responder.py`). The reply is built from fixed sentence templates, e.g.
   "HDFC Mid Cap: NAV went down by −0.41% (−₹0.9610). From ₹234.4920 on 30 Nov 2026 to ₹233.5310 on
   07 Dec 2026.", followed by the date range, a "Show calculation" section (the records used and
   the formula with real values) and the disclaimer. Explanation questions ("What is NAV?") get the
   best knowledge paragraph and its source file. The API returns this to the website.

## Install and run

```bash
pip install -r requirements.txt
python -m navwatch.seed                    # first load: 30 days + knowledge + intents into data/chroma
python -m navwatch.scheduler               # keep running: updates at 23:30 and 09:00 IST
python -m navwatch.scheduler --run-now     # or: run the update job once
pytest                                     # all tests (no internet needed once the model is downloaded)
```

The first run downloads the embedding model once (about 80 MB, to `~/.cache/chroma/onnx_models`, or
to the folder in `NAVWATCH_MODEL_DIR`).

### API (FastAPI) and website (Next.js)

```bash
uvicorn backend.api:app --port 8000        # API at http://localhost:8000, docs at /api/docs
cd frontend && npm install && npm run dev  # website at http://localhost:3000
```

| Endpoint | Returns |
|---|---|
| `GET /api/health` | `{"status": "ok"}` |
| `GET /api/overview?threshold=1.0` | All 5 funds: latest NAV, 1/7/30-day changes, sparkline, days over threshold, recent big moves |
| `GET /api/funds/{code}?period=7&threshold=1.0` | One fund: change, 30-day series, risk figures, alerts, ledger |
| `GET /api/funds/{code}/csv` | CSV download: `nav_date, nav, daily_change_pct` |
| `GET /api/compare` | Indexed series for all 5 funds and the comparison table |
| `POST /api/ask` | `{"question", "selected_scheme_code", "threshold"}` → the reply (20 per minute per IP) |
| `GET /api/status` | Latest 14 update runs, next run times, data source |
| `GET /api/snapshot` | The landing page's data, built live |

Every number is returned as an exact string and a ready-to-show `*_display` string; the website
shows only the display strings and never calculates. An unknown fund gives `404` with "NAVWatch
tracks 5 funds, and {code} isn't one of them." Website pages: `/` (landing), `/app` (overview),
`/app/fund/{code}`, `/app/compare`, `/app/ask`, `/app/status`, `/methodology`; ⌘K / Ctrl+K opens
the command palette.

## How the updates run

* **Local (APScheduler):** `python -m navwatch.scheduler` runs the update at **23:30 IST** (AMFI
  publishes late in the evening) and a **09:00 IST catch-up**. Runs missed by up to an hour still
  happen once. It also catches up straight away when it starts. Each run adds **every** NAV after
  the latest stored date, so the next run fills any gap; weekends and holidays log "No new NAV".
* **Cloud (GitHub Actions):** `.github/workflows/nightly.yml` runs the same job at the same times
  (UTC cron `0 18 * * *` and `30 3 * * *`) and commits `data/chroma/` plus the website's snapshot
  files. It needs **Settings → Actions → General → Workflow permissions → Read and write
  permissions**. GitHub may start scheduled runs up to about an hour late; the catch-up logic
  fills any gap.
* After every run the scheduler re-exports `frontend/public/data/snapshot.json` and
  `app-snapshot.json`; a failed export never undoes the NAV update.
* The website's app pages read through the API on every load, refetch on tab focus and every
  15 minutes, and fall back to `app-snapshot.json` only if the API is unreachable. "Live" means
  the latest published NAV – NAVs are published once a day, not during it.

## Deploy

1. **GitHub:** push this folder to a repository and set the workflow permissions above. The
   nightly workflow then keeps `data/chroma/` up to date.
2. **API on Render:** New → Blueprint → this repository (`render.yaml`). The build installs the
   packages and downloads the embedding model into the project. Set `NAVWATCH_FRONTEND_ORIGIN`
   to the Vercel URL (for CORS). Auto-deploy is on, so every nightly commit redeploys the API with
   the new data. The API uses about 315 MB of memory with the model loaded, within the free
   plan's 512 MB.
3. **Website on Vercel:** import the repository with **Root Directory `frontend`**. Set
   `NEXT_PUBLIC_API_URL` to the Render URL and `NEXT_PUBLIC_SITE_URL` to the site's URL
   (see `frontend/.env.example`). Each nightly commit also rebuilds the site with fresh snapshots.
4. Put both live links at the top of this README.

On Render's free plan the API sleeps when idle. The website then shows last night's snapshot with a
"Waking the data server" banner until it answers (usually under a minute).

**Website budgets checked locally** (production build): first-load JavaScript is 152 kB on the
landing page and at most 175 kB on app pages (gzipped; budgets 180 / 220 kB). Layout shift is 0 on
every page, and the landing headline paints first (LCP ≈ 0.3 s locally). Run Lighthouse on the
deployed site to confirm.

## Guardrails

| # | Rule | Enforced by |
|---|------|-------------|
| G1 | All changes are calculated in code | NAVs read only by exact metadata filters; `calculations.py` (Decimal only); fixed templates; no AI ever produces a number |
| G2 | Always show the date range | `guardrails.finalise_reply()` raises if a reply with a number lacks `Date range:` |
| G3 | Never predict | prediction words refused by rule before any embedding, plus a "prediction" intent; no forecasting code |
| G4 | Show the disclaimer | added to every reply, refusals included, and to every page footer |
| G5 | Decline off-topic questions | similarity below 0.45, or the "off_topic" intent → off-topic refusal |
| G6 | No advice | advice words refused by rule, plus an "advice" intent; comparisons in fixed fund order, never ranked |
| G7 | Explain every number | every reply with numbers carries the calculation (records used and the formula with real values) |

Fixed refusal texts (word for word):

* **Prediction:** I can't predict future NAVs. NAVWatch only reports how NAVs have already changed. Try asking: How has this fund's NAV changed this week?
* **Advice:** I can't give buy, sell or investment advice. I can show how a fund's NAV has changed over the last 30 days.
* **Off-topic:** I can only answer questions about the NAVs of the 5 tracked funds: HDFC Defence, HDFC Flexi Cap, HDFC Mid Cap, HDFC Short Term and HDFC Small Cap.

## Tests

`pytest` runs 219 tests, phase by phase: configuration, loading (mocked HTTP and saved real
responses in `tests/fixtures/`), cleaning, chunking, embeddings, the vector database and seed, the
spec's fixed dataset and every expected value (changes, thresholds including the 1.00% boundary,
volatility 1.38%, max drawdown −2.53%, indexed values), all 14 example questions of spec section
17.3, every guardrail and fixed text, the scheduler (repeat runs, filling gaps, timeouts) and every
API endpoint. No test calls the internet or a real AI service; the embedding model is used from
the local copy (`tests.yml` downloads it before the tests run).

## Demo script (5 minutes)

1. **The problem (30 s):** checking 5 fund NAVs by hand is slow, and most tools mix past data with predictions. NAVWatch tracks the past only, automatically and honestly.
2. **Live app (1 min):** open the public link and the HDFC Mid Cap page: latest NAV, period change, risk figures, the 30-day chart and its date range.
3. **Automation (45 s):** open the GitHub Actions tab, show last night's run and its `data/chroma` commit; point to the Status page.
4. **The pipeline (45 s):** walk through Load → Clean → Chunk → Embed → Vector DB using the section above.
5. **Alerts (30 s):** change the threshold from 1% to 2% and show the alerts update.
6. **Questions (1 min):** ask "How has this fund's NAV changed this week?" and open "Show calculation"; then "What is NAV?" (answered from the knowledge base).
7. **Guardrails (45 s):** ask "Will defence go up next week?", "Should I buy small cap?", "Who won the match?" (all refused); point to the disclaimer.
8. **Quality (15 s):** show `pytest` passing.

| Likely question | Short answer |
|---|---|
| Why a vector database if numbers must be exact? | Numbers are stored as exact text and read by exact filters; similarity search is only used to understand questions and find explanations. |
| Why not predict NAVs? | Nobody can reliably predict them; a prediction could mislead an investor. |
| Why Decimal instead of float? | Float rounding errors can change money figures; Decimal keeps exact values. |
| Why ONNX instead of sentence-transformers? | Same model and same vectors, but about 90 MB instead of 1–2 GB of PyTorch, so it fits a free server. |
| What if the data source is down? | Retries (5/15/45 s), logging, catch-up runs; the app keeps showing stored data. |
| Why only ~21 NAVs in 30 days? | NAVs are published on business days only. |

---

*Past performance doesn't guarantee future returns.* NAVWatch is not investment advice. Data source: MFapi.in (AMFI data).
