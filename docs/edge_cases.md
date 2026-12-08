# NAVWatch – Edge cases

How NAVWatch behaves in unusual situations, and where each case is handled and tested.
Test data in examples is the spec's section 17 dataset unless a real date is given.

## 1. Dates and missing days

| Case | Behaviour | Where / test |
|---|---|---|
| Weekends and market holidays | No NAV is published, so no row exists; nothing is invented. About 21 rows per 30 days is normal. | `cleaner.py`; `test_cleaner.py` |
| Monday's daily change | Compared with the previous business day (Friday), not Sunday: 30 Nov 2026 = +0.40% vs 27 Nov. | `cleaner.py`, `calculations.py`; `test_cleaner.py` |
| "Today" is a holiday or weekend | The end date is the latest **stored** NAV, never today's date. | `calculations.end_date` |
| First row of the 30-day window | The single latest row before the window is kept as an **anchor**, so the first day has a daily change. | `cleaner.py` (seed mode); `test_cleaner.py` |
| No row old enough for the period | The earliest stored row is used, `partial = True`, and the reply adds "Note: data is only available from {date}, so this covers a shorter period than you asked for." (30-day change on the test data). | `calculations.change_over_period`; `test_calculations.py` |
| Funds with different latest dates | Each fund uses its own dates; the comparison adds a note. | `responder.compare_text`, `views.compare` |
| Dates in the future in the source data | Ignored: only dates up to today are kept. | `cleaner.py`; `test_scheduler_job.py` |
| Scheduled run is missed or late | The next run adds **every** date after the latest stored one (stored to 01 Dec + data to 04 Dec → adds 02, 03, 04 Dec). | `scheduler.py`; `test_scheduler_job.py` |
| Weekend run | Logged as "No new NAV"; nothing else changes. | `scheduler.py`; `test_scheduler_job.py` |

## 2. Bad or missing data from MFapi

| Case | Behaviour | Where / test |
|---|---|---|
| Timeout, connection error, HTTP 5xx | Retried 3 times after 5, 15 and 45 s, then `LoadError`. | `loader.py`; `test_loader.py` |
| Invalid JSON, status ≠ "SUCCESS", empty data | `LoadError` at once (no retry). | `loader.py`; `test_loader.py` |
| One fund fails | Its run is logged as an error ("Failed: timeout") and the other funds still update. | `seed.py`, `scheduler.py`; `test_scheduler_job.py`, `test_vectordb.py` |
| NAV "N.A.", empty, zero or negative | That row is dropped and logged; other rows are kept. | `cleaner.py`; `test_cleaner.py`, `test_scheduler_job.py` |
| Impossible or empty date ("31-02-2026") | Row dropped and logged. | `cleaner.py`; `test_cleaner.py` |
| Duplicate dates | First occurrence kept, the rest logged. | `cleaner.py`; `test_cleaner.py` |
| Unsorted data | Sorted oldest first; dates must then be strictly increasing. | `cleaner.py`; `test_cleaner.py` |
| A fund has no data at all yet | The nightly job seeds that fund first; the API says "No NAV data yet for {fund}." | `scheduler.py`, `responder.py`; `test_guardrails.py` |
| Only one stored NAV | "Not enough NAV history yet for {fund} to calculate a change." | `responder.py`; `test_guardrails.py` |

## 3. Numbers and rounding

| Case | Behaviour | Where / test |
|---|---|---|
| Exact NAV values | Stored as text in metadata ("231.59500") and read with `Decimal`; never a `float`. | `chunker.py`, `vectordb.py`; `test_vectordb.py`, `test_calculations.py` |
| Threshold boundary | Uses the **unrounded** daily change: 01 Dec 2026 is +0.99601…% (shown as +1.00%) and does **not** cross 1.0%. | `calculations.threshold_days`; `test_calculations.py` |
| No day crosses the threshold | "{fund}: no day moved by ±3.00% or more. Biggest move was −2.53% on 27 Nov 2026." | `responder.py`; `test_guardrails.py` |
| Flat day | Shown as 0.00% and counted as "flat". | `calculations.py`; `test_calculations.py` |
| Fewer than 2 daily changes | Volatility shows "Not enough data". | `calculations.sample_std` |
| NAV never falls below a peak | Max drawdown = 0.00%. | `calculations.max_drawdown`; `test_risk_and_compare.py` |
| Two equal peaks | The earlier peak date is kept for the drawdown. | `calculations.max_drawdown`; `test_risk_and_compare.py` |
| Negative values in the UI | Shown with the real minus sign (−0.19%, −₹0.2000). | `views.ui`; `test_api.py` |

## 4. Questions

| Case | Behaviour | Where / test |
|---|---|---|
| Empty question | "Please type a question about one of the tracked funds." | `answer.py`; `test_guardrails.py` |
| Prediction ("Will HDFC go up next week?") | Prediction refusal, by word rule **before any embedding**. | `guardrails.py`; `test_guardrails.py` |
| Advice ("Should I buy HDFC Small Cap?") | Advice refusal, by word rule before any embedding. | `guardrails.py`; `test_guardrails.py` |
| "What does HDFC Defence invest in?" | Not advice: answered from `funds/151750.md`. | `guardrails.is_advice_request`; `test_answer.py` |
| Off-topic ("Who won the cricket match?") | Off-topic refusal (best intent similarity < 0.45, or the off_topic intent). | `answer.py`; `test_guardrails.py` |
| Period over 30 days ("last 90 days") | "NAVWatch answers questions for periods up to 30 days. Please ask about 30 days or less." | `questions.find_period`; `test_answer.py` |
| Threshold outside 0.1–10% ("15 percent") | "Please choose a threshold between 0.1% and 10%." | `questions.threshold_in_range`; `test_answer.py` |
| No fund named | The fund selected in the UI is used. | `answer.choose_funds`; `test_answer.py` |
| Only "HDFC" named | Not an alias (all five funds are HDFC): the UI fund is used. | `config.py`, `questions.py`; `test_answer.py` |
| Alias inside another word ("debtor") | Not matched: whole-word, case-insensitive matching only. | `questions.find_alias_funds`; `test_answer.py` |
| Several funds named, or "all funds" | All of them, always in the fixed fund order, never ranked. | `questions.py`, `responder.py`; `test_guardrails.py` |
| "Which fund moved the most?" (also fell, most volatile, moved more than x%) | All funds side by side with a note that NAVWatch doesn't rank funds. "Will" and "should" versions are still refused. | `questions.py`, `answer.py`; `test_answer.py` |
| Compare with one fund named | All five funds are compared. | `answer.select` |
| Generic question close to several fund pages | Not assigned to a fund unless one page is ≥ 0.05 closer than the rest; the UI fund is used. | `answer.fund_from_knowledge` |
| Fund name sways the question type | Fund names are masked to "it" before choosing the intent. | `questions.mask_funds`; `test_api.py` |
| Knowledge question with no good match | "I don't have an explanation for that yet." (best similarity < 0.40). | `answer.knowledge_reply`; `test_answer.py` |
| Very long question | The website limits questions to 300 characters (a counter appears after 250). | `frontend/src/lib/ask.ts` |
| Too many questions | 21st question in a minute from one IP → 429 "Too many questions at once. Wait a minute and try again." | `backend/api.py`; `test_api.py` |
| Opinion words in replies ("good", "likely", …) | Rejected by the reply checker. | `guardrails.check_wording`; `test_guardrails.py` |
| Reply with a number but no date range | The reply builder raises an error; it can never be shown. | `guardrails.ensure_date_range`; `test_guardrails.py` |

Definition questions ("What is a growth option?", "Define max drawdown") whose closest examples are knowledge questions are answered from the knowledge base when a paragraph matches at 0.40 or more; definition-shaped off-topic questions ("What is the capital of France?") are still refused.

## 5. Storage and re-runs

| Case | Behaviour | Where / test |
|---|---|---|
| Seed run twice | Adds nothing the second time (stable ids, unchanged chunks skipped). | `vectordb.add_new`; `test_vectordb.py` |
| Same day upserted twice | One chunk. | `test_vectordb.py` |
| Knowledge paragraph edited or removed | Re-embedded, or deleted from the collection, on the next seed. | `seed.seed_reference` |
| Seed and daily run in the same second | The second run-log id gets a `_{job}` suffix so nothing is overwritten. | `vectordb.log_run` |
| Vector database missing or empty | API returns 503 "No NAV data yet. Run `python -m navwatch.seed` first." | `backend/api.py`; `test_api.py` |
| Embedding model not downloaded | Downloaded once on first use (~80 MB); CI downloads it before the tests so no test needs the internet. | `embedder.py`, `tests.yml` |
| Snapshot export fails | Logged only; the NAV update itself is already saved. | `scheduler.export_snapshots`; `test_scheduler_job.py` |
| Search right after writing a fresh database | ChromaDB 1.x sometimes can't read a search index the same process just wrote ("hnsw segment reader: Nothing found on disk"; about 6% of fresh test databases). `search()` then resets the cached ChromaDB clients and retries once; every open store reconnects. Measured: 0 failures in 653 fresh databases after the fix (50 in 783 before). | `vectordb.reset_clients`; `test_vectordb.py` |

## 6. Website

| Case | Behaviour |
|---|---|
| API slow (Render waking, > 4 s) | Banner "Waking the data server…", and last night's snapshot is shown meanwhile. |
| API unreachable | "Couldn't reach the data server. Showing last night's snapshot from {date}." with Try again; Ask is disabled with that reason. |
| Unknown fund URL (`/app/fund/999999`) | "NAVWatch tracks 5 funds, and 999999 isn't one of them." with links to the five funds. |
| 3D not available, or "Reduce 3D" on | 2D charts / SVG posters instead. |
| Reduced motion | Animations replaced by instant changes. |
