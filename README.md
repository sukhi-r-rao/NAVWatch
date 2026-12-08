# NAVWatch – Daily NAV Tracker

> **Live site:** _added after deployment_ · **API:** _added after deployment_

NAVWatch tracks the daily NAV (Net Asset Value, the price of one unit) of 5 HDFC Mutual Fund
schemes. It stores the NAV history in a local SQLite database, adds each new NAV automatically
every night, and answers simple questions about how a fund's NAV has **already** changed.

It never predicts future NAVs, never gives buy/sell advice, always shows the date range and always
shows the disclaimer: *Past performance doesn't guarantee future returns.*

## The 5 datasets

| # | Fund | Scheme code | Data (MFapi.in) | Reference page |
|---|------|-------------|-----------------|----------------|
| 1 | HDFC Defence Fund – Direct Plan – Growth | 151750 | https://api.mfapi.in/mf/151750 | [Groww](https://groww.in/mutual-funds/hdfc-defence-fund-direct-growth) |
| 2 | HDFC Flexi Cap Fund – Direct Plan – Growth (formerly HDFC Equity Fund) | 118955 | https://api.mfapi.in/mf/118955 | [Groww](https://groww.in/mutual-funds/hdfc-equity-fund-direct-growth) |
| 3 | HDFC Mid Cap Fund – Direct Plan – Growth | 118989 | https://api.mfapi.in/mf/118989 | [Groww](https://groww.in/mutual-funds/hdfc-mid-cap-fund-direct-growth) |
| 4 | HDFC Short Term Fund – Direct Plan – Growth | 119016 | https://api.mfapi.in/mf/119016 | [Groww](https://groww.in/mutual-funds/hdfc-short-term-fund-direct-plan-growth) |
| 5 | HDFC Small Cap Fund – Direct Plan – Growth | 130503 | https://api.mfapi.in/mf/130503 | [Groww](https://groww.in/mutual-funds/hdfc-small-cap-fund-direct-growth) |

Groww pages only identify the funds; the app never reads data from Groww. MFapi.in serves the
official AMFI NAVs. NAVs are published on business days only, so 30 calendar days hold about
18–22 NAVs. That is normal, not missing data.

## Architecture

```
MFapi.in ──► api_client.py (retries, exact Decimal parsing)
                 │
   seed.py / scheduler.run_daily_job()  ◄── APScheduler (local, 23:30 + 09:00 IST)
                 │                      ◄── GitHub Actions (cloud, same times)
                 ▼
          data/navwatch.db (SQLite: funds, nav_history, fetch_log)
                 │
                 ▼
 question ──► query_parser.py (rules)  ─┐
          └─► ai_parser.py (optional) ──┴─► labels only ──► calculations.py ──► responder.py ──► guardrails.py ──► UI
```

The question parser (rule-based or AI) only passes labels (fund, question type, period).
`calculations.py` produces every number. `docs/architecture.png` is added with the frontend.

## Install and run

```bash
pip install -r requirements.txt
python -m navwatch.seed                    # loads the last 30 days (about 30 seconds)
python -m navwatch.scheduler               # terminal 1: leave running for nightly updates
python -m navwatch.scheduler --run-now     # or: run the update job once
pytest                                     # tests (no internet needed)
```

### Website (Next.js) and API (FastAPI)

```bash
uvicorn backend.api:app --port 8000        # API at http://localhost:8000
cd frontend && npm install && npm run dev  # website at http://localhost:3000
```

Pages: `/` (landing), `/app` (overview), `/app/fund/{code}`, `/app/compare`, `/app/ask`,
`/app/status`, `/methodology`. Press ⌘K / Ctrl+K anywhere in the app for the command palette.
The website shows only the API's ready-formatted figures; it never calculates NAVs itself.

## Deploy

1. **GitHub:** push this folder to a repository. The nightly workflow
   (`.github/workflows/nightly-nav-update.yml`) then fetches new NAVs at 23:30 and 09:00 IST and commits
   `data/navwatch.db` plus both snapshot files.
2. **API on Render:** New → Blueprint → this repository (`render.yaml`). Set
   `NAVWATCH_FRONTEND_ORIGIN` to the Vercel URL (for CORS) and, optionally, `ANTHROPIC_API_KEY`.
   Auto-deploy is on, so every nightly commit redeploys the API with the new data.
3. **Website on Vercel:** import the repository with **Root Directory `frontend`**. Set
   `NEXT_PUBLIC_API_URL` to the Render URL and `NEXT_PUBLIC_SITE_URL` to the site's URL
   (see `frontend/.env.example`). Each nightly commit also rebuilds the site with fresh snapshots.
4. Put both live links at the top of this README.

On Render's free plan the API sleeps when idle. The website then shows last night's snapshot with a
"Waking the data server" banner until it answers (usually under a minute).

**Budgets checked locally** (production build): first-load JavaScript is 152 kB on the landing page
and at most 175 kB on app pages (gzipped; budgets 180 / 220 kB). Layout shift is 0 on every page,
and the landing headline paints first (LCP ≈ 0.3 s locally). Run Lighthouse on the deployed site to confirm.

## How the schedulers work

* **Local (APScheduler):** `python -m navwatch.scheduler` runs `run_daily_job()` at **23:30 IST**
  (AMFI publishes late in the evening) and a **09:00 IST catch-up**. Runs missed by up to an hour
  still happen once (`misfire_grace_time=3600`, `coalesce=True`). The scheduler only adds NAVs
  while it and the computer are running. Each run adds **every** NAV after the last stored date, so
  the next run fills any gap automatically.
* **Cloud (GitHub Actions):** `.github/workflows/nightly-nav-update.yml` runs the same job at the
  same times (UTC cron `0 18 * * *` and `30 3 * * *`) and commits the updated `data/navwatch.db`.
  GitHub may start scheduled runs up to about an hour late at busy times. That is fine: the
  catch-up logic fills any gap.
* Set `NAVWATCH_READ_ONLY=1` in the hosted app: it then never writes to the database and shows
  "Data is updated nightly by GitHub Actions."
* The scheduler also runs one catch-up when it starts, and after every run it re-exports
  `frontend/public/data/snapshot.json` and `app-snapshot.json` (a failed export never breaks the update).

### How the website stays on real data

* NAVs are published once a day, so "live" means the latest published NAV, not intraday prices.
* The app pages (`/app/...`) read the database through the API on every load, refetch when the tab
  regains focus and every 15 minutes, and only fall back to `app-snapshot.json` if the API is down.
* The landing page paints from the bundled `snapshot.json`, then fetches `GET /api/snapshot` and
  swaps in the live data if it is newer, so it never needs a rebuild to show tonight's NAVs.

## Guardrails

| # | Rule | Enforced by |
|---|------|-------------|
| G1 | All changes are calculated in code | `calculations.py` (Decimal only); replies built from fixed templates |
| G2 | Always show the date range | `guardrails.finalise_reply()` raises if a numeric reply lacks `Date range:` |
| G3 | Never predict | prediction words refused first; no forecasting code; risk labelled "Past 30 days" |
| G4 | Show the disclaimer | `add_disclaimer()` on every reply |
| G5 | Decline off-topic questions | relevance check + no-type-match → off-topic refusal |
| G6 | Explain every number | each numeric reply carries a "Show calculation" panel (records, formula, tables) |
| G7 | AI never touches numbers | AI returns validated labels only; never sees NAV data; prediction/advice checks run first |

## Optional AI mode

Set `ANTHROPIC_API_KEY` (in the environment or a `.env` file) to let `claude-haiku-5-5`
classify casually worded questions ("did small cap tank this week", "kal defence fund ka kya
hua?"). The model returns JSON labels only (intent, scheme codes, period, threshold), which code
validates. On any failure, timeout or invalid output the rule-based parser is used silently.
Without a key the app runs fully in rule-based mode. Never commit the key.

> Note: the spec asks for `temperature=0`, but `claude-haiku-5-5` rejects non-default
> temperature values. The call instead uses structured JSON output with thinking off at low effort.
> Every label is still validated in code, so this cannot change any number.

## Tests

`pytest` runs 150+ tests covering the fixed dataset in spec section 16 (changes, thresholds,
volatility, drawdown, indexed values), the parser, the AI parser (fake model), every guardrail,
the API client (saved fixtures in `tests/fixtures/`) and the scheduler job. No test calls the
internet or a real AI API.

## Demo script (5 minutes)

1. **The problem (30 s):** checking 5 fund NAVs by hand is slow, and most tools mix past data with predictions. NAVWatch tracks the past only, automatically and honestly.
2. **Live app (1 min):** open the public link, show the Fund view for HDFC Mid Cap: summary cards, past risk cards, the 30-day chart and its date range.
3. **Automation (45 s):** open the GitHub Actions tab, show last night's run and its commit; point to "Last NAV stored".
4. **Alerts (30 s):** change the threshold from 1% to 2% and show the alerts table update.
5. **Compare (30 s):** open Compare funds; point out how differently HDFC Short Term (debt) and HDFC Small Cap moved.
6. **Questions (1 min):** ask "How has this fund's NAV changed this week?" and open "Show calculation"; then a casual question in AI mode.
7. **Guardrails (45 s):** ask "Will defence go up next week?", "Should I buy small cap?", "Who won the match?" (all refused); point to the disclaimer.
8. **Quality (30 s):** show `pytest` passing and the green tests badge.

| Likely question | Short answer |
|---|---|
| Why not predict NAVs? | Nobody can reliably predict them; a prediction could mislead an investor. |
| Why Decimal instead of float? | Float rounding errors can change money figures; Decimal keeps exact values. |
| What if the API is down? | Retries (5/15/45 s), logging, catch-up runs; the app keeps showing stored data with a warning. |
| Can the AI make up numbers? | No. It only returns labels that code checks, and never sees NAV data. |
| Why only ~21 NAVs in 30 days? | NAVs are published on business days only. |

---

*Past performance doesn't guarantee future returns.* Data source: MFapi.in (AMFI data).
