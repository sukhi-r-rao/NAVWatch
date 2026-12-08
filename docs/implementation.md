# NAVWatch – Implementation

How the v2 specification (SQL → vector database pipeline) was built, module by module, with the
decisions taken along the way and the current status. Status as of 08 Dec 2026.

## Technology

| Part | Used | Note |
|---|---|---|
| Language | Python 3.14 | Spec allows 3.11+; CI, the nightly job and Render all use 3.14 |
| Loading | `requests` | 15 s timeout, 3 retries (5 / 15 / 45 s) |
| Cleaning | `pandas`, then `decimal.Decimal` | Never `float` for NAVs or percentages |
| Embeddings | all-MiniLM-L6-v2 via **ONNX Runtime** (ChromaDB's built-in export) | See decision 1 |
| Vector database | ChromaDB `PersistentClient("data/chroma")`, cosine | The only data store |
| Scheduler | APScheduler 3 (local), GitHub Actions (cloud) | 23:30 and 09:00 IST |
| API | FastAPI + Uvicorn, slowapi | 20 questions / minute / IP |
| Website | Next.js 15, React 19, Tailwind, Recharts, three.js | Shows only API display strings |
| Tests | pytest | No internet; uses the locally cached model |

## Modules (`navwatch/`)

| Module | Responsibility |
|---|---|
| `config.py` | Funds (codes, official names, aliases, Groww links), paths, times, thresholds 0.45 / 0.50 / 0.40, chunk size 400 / 50, disclaimer, IST clock |
| `loader.py` | Step 1: `fetch_fund(code)` → `{"meta", "data"}`, `LoadError` |
| `cleaner.py` | Step 2: `clean(raw, code, today, mode)` → `CleanRecord` list (seed / daily modes, anchor row) |
| `chunker.py` | Step 3: daily, weekly, knowledge and intent chunks; `split_text` (≤ 400 chars, ~50 overlap, word boundaries) |
| `intents.py` | 8–10 example questions for each of 9 intents |
| `embedder.py` | Step 4: `embed()`, `embed_query()`; one model per process; pads each batch only to its longest text |
| `vectordb.py` | Step 5: `VectorStore` – `add_new`, `upsert_chunks`, `get_daily_records` (the only numeric read), `latest_date`, `previous_record`, `search`, `log_run`, `recent_runs` |
| `seed.py` | First 30-day load + knowledge + intents; safe to re-run |
| `scheduler.py` | Nightly job for new dates only; `--run-now`; snapshot export |
| `calculations.py` | All maths (pure functions, Decimal): changes, daily changes, threshold days, volatility, max drawdown, best/worst day, indexed values; display formatting |
| `guardrails.py` | Fixed refusal texts, prediction/advice word rules, date-range check, disclaimer |
| `questions.py` | Question labels and rule parts: aliases, "all funds", period, threshold, fund-name masking |
| `answer.py` | Flow B: guardrails → intent → fund → period/threshold → exact reads → reply |
| `responder.py` | Fixed reply templates and the calculation object (entries, formula, LaTeX, tables) |
| `views.py` | API response shapes and the website snapshots |
| `export_snapshot.py` | Writes `frontend/public/data/snapshot.json` and `app-snapshot.json` |

Removed in v2: `db.py` (SQLite), `api_client.py` (→ `loader.py`), `query_parser.py` and
`ai_parser.py` (→ `answer.py` + `questions.py`), and `data/navwatch.db`.

## Build phases and tests

Each phase was finished only when its tests passed.

| Phase | Work | Tests |
|---|---|---|
| 0 Setup | Folders, requirements, config | `test_config.py` (2) |
| 1 Load | `loader.py`; one saved real response per fund in `tests/fixtures/{code}.json` | `test_loader.py` (12) |
| 2 Clean | `cleaner.py` | `test_cleaner.py` (7): messy rows, anchor, window, 30 Nov = +0.40% |
| 3 Chunk | `chunker.py`, `knowledge/*.md`, `intents.py` | `test_chunker.py` (9) |
| 4 Embed | `embedder.py` | `test_embedder.py` (5): 384 values, length 1, same text → same vector |
| 5 Vector DB | `vectordb.py`, `seed.py` | `test_vectordb.py` (7): upsert twice = 1 chunk, exact reads, seed repeatable |
| 6 Calculations | Section 17 values, also read back from ChromaDB | `test_calculations.py` (20), `test_risk_and_compare.py` (12) |
| 7 Answering | `answer.py`, `questions.py`, guardrails | `test_answer.py` (32, all of section 17.3), `test_guardrails.py` (74, G1–G7) |
| 8 Scheduler | `scheduler.py`, `nightly.yml`, `tests.yml` | `test_scheduler_job.py` (8): twice → 0 new, gap 02–04 Dec filled, timeout → error, others continue |
| 9 API | `backend/api.py` on the vector store | `test_api.py` (19) |
| 10 Frontend | Already built; small updates for knowledge answers pending | Manual |
| 11 Deploy | Render + Vercel | Pending (needs the owner's accounts) |

Total: **219 tests**; the full suite passed 8 consecutive runs after the ChromaDB fix.

## Decisions taken (and why)

1. **ONNX instead of sentence-transformers.** Same model (all-MiniLM-L6-v2), same 384 normalised
   numbers (checked: max difference 6 × 10⁻⁸), but about 90 MB instead of 1–2 GB of PyTorch, so the
   API fits Render's free plan (512 MB RAM). Chosen by the project owner.
2. **Pad each batch only to its longest text.** ChromaDB pads every text to 256 tokens; our texts
   are 15–60 tokens. Same vectors, about 30× faster (117 texts: 18 s → 0.6 s).
3. **Intent voting window (0.10).** Only intent hits close to the best one are added up, so one
   clear match ("What is the weather today?", 0.85) is not outvoted by several weak ones.
4. **Fund matching margin (0.05).** A fund page must be clearly closer than every other fund;
   otherwise generic questions ("How has this fund's NAV changed?") picked a random fund.
5. **"What does X invest in?" is not advice.** The spec's advice word "invest" otherwise refused
   the spec's own knowledge example.
6. **Knowledge evidence.** A question matching a knowledge paragraph strongly (≥ 0.55, better than
   any intent) is answered from the knowledge base, e.g. "What is a direct plan?".
7. **Fund names masked to "it" when choosing the question type**, so "How volatile is HDFC Defence?"
   is a risk question, not a fund description.
8. **Reply object = spec fields + existing fields.** The API returns everything section 11 asks for
   (kind, question_type, scheme_codes, blocks, calculation with `formula`, parser "embedding",
   disclaimer) and keeps the fields the website already uses.
9. **One ChromaDB client per folder per process**, and **reset-and-retry-once** when ChromaDB can't read
   a search index it has just written (see Current status).
10. **`fetched_at` in daily metadata** (extra to the spec) gives the site's "saved at 23:31" line.

## How to run

```bash
pip install -r requirements.txt
python -m navwatch.seed                   # load 30 days + knowledge + intents into data/chroma
python -m navwatch.scheduler --run-now    # run the daily update once
python -m navwatch.scheduler              # keep running: 23:30 and 09:00 IST
uvicorn backend.api:app --port 8000       # API at http://localhost:8000 (docs at /api/docs)
cd frontend && npm install && npm run dev # website at http://localhost:3000
pytest                                    # all tests, no internet
```

The first run downloads the embedding model once (~80 MB, to `~/.cache/chroma/onnx_models`).

## Current status

- Phases 0–9 built and tested; real data for all five funds up to 07 Dec 2026 is in `data/chroma`.
- **Fixed – ChromaDB index read error:** about 6% of freshly written databases could not be searched in
  the same process ("hnsw segment reader: Nothing found on disk"), which broke about one full test run
  in four. Waiting did not help; a fresh client always worked. `search()` now resets the cached clients
  and retries once, and every open store reconnects (`vectordb.reset_clients`). Measured: 0 failures in
  653 fresh databases (50 in 783 before); 8 of 8 full test runs pass.
- All 42 extra test phrasings are understood correctly, including definition questions such as
  "What is a growth option?".
- Hosting: the API uses about 315 MB with the model loaded (Render free plan: 512 MB); the
  embedding cache is capped at 2,048 texts so memory stays flat on a long-running server, and
  the model downloads into the project during the Render build (`NAVWATCH_MODEL_DIR`).
- Snapshot files and the website's API types were regenerated from ChromaDB; every endpoint was checked
  by hand on the running server (25–50 ms per request).
- README rewritten for v2, including the one-page pipeline explanation.
- Not yet done: website tweaks for knowledge answers, deployment.
- Nothing from the v2 work has been committed or pushed yet.
