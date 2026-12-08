# NAVWatch – Architecture

NAVWatch has three parts: a **Python pipeline and question engine** (`navwatch/`), a **FastAPI
backend** (`backend/api.py`) and a **Next.js website** (`frontend/`). The only data store is a
**ChromaDB vector database** in `data/chroma/`.

```mermaid
flowchart LR
    subgraph A["Flow A – getting data in (seed + every night)"]
        M[MFapi.in] --> L[1 Load<br/>loader.py] --> C[2 Clean<br/>cleaner.py] --> K[3 Chunk<br/>chunker.py] --> E[4 Embed<br/>embedder.py] --> S[(5 Store<br/>ChromaDB<br/>data/chroma)]
    end
    subgraph B["Flow B – answering a question"]
        Q[Question] --> G{Rule guardrails<br/>empty / prediction / advice}
        G -->|refused| R[Fixed refusal text]
        G --> I[Embed question<br/>search 'intents'] --> F[Fund: alias / 'all' /<br/>fund knowledge / UI fund] --> P[Period + threshold<br/>regex]
        P --> X[Exact metadata read<br/>get_daily_records] --> CA[calculations.py<br/>Decimal maths] --> T[Fixed template<br/>+ date range + calculation<br/>+ disclaimer]
        P -->|knowledge| KN[Search 'knowledge'<br/>best paragraph + source]
    end
    S --> X
    S --> I
    S --> KN
    T --> API[FastAPI<br/>backend/api.py] --> W[Next.js website]
    KN --> API
```

## The key design rule

A vector database finds things that are *similar*; NAV numbers must be *exact*. So:

- Every daily chunk stores its exact NAV as a **text string in its metadata** (e.g. `"231.59500"`).
- Every calculation reads records with **metadata filters** (fund + date range) through one function,
  `VectorStore.get_daily_records()` – never by similarity search.
- **Similarity search is used only to understand the question** (its type and fund) and to find
  explanation text. This is how guardrail G1 ("all changes calculated in code") stays true.

## Flow A – getting data in

| Step | Module | What it does |
|---|---|---|
| 1 Load | `loader.py` | `GET https://api.mfapi.in/mf/{code}`, 15 s timeout, retries after 5, 15 and 45 s on timeouts / non-200; `LoadError` on bad JSON, non-`SUCCESS` status or empty data. |
| 2 Clean | `cleaner.py` | pandas DataFrame → parse `dd-mm-yyyy` dates → `Decimal(str(nav))` → drop bad / zero / negative / duplicate rows (logged) → sort → window (seed: today − 30 days + one anchor row; daily: only dates after the latest stored one) → daily change % vs the previous business day. |
| 3 Chunk | `chunker.py` | Four chunk types with stable ids (re-runs never duplicate): **A** daily record `118989_20261204`, **B** weekly window `118989_W202649`, **C** knowledge paragraph `kb_glossary_0`, **D** intent example `intent_change_0`. |
| 4 Embed | `embedder.py` | all-MiniLM-L6-v2 run with ONNX Runtime (ChromaDB's built-in export; no PyTorch). 384 numbers per text, normalised, batch size 64, cached per process. |
| 5 Store | `vectordb.py` | ChromaDB `PersistentClient("data/chroma")`, cosine distance; chunks whose id and text are unchanged are skipped, so re-running adds nothing. |

`seed.py` runs Flow A for the first 30 days plus the knowledge and intent chunks.
`scheduler.py` runs it every night for new dates only, then rebuilds the weekly chunk of every
week that got a new day, logs each fund to `run_log`, and re-exports the website's snapshot files.

## The vector database

| Collection | Contents | Embedded? |
|---|---|---|
| `nav_records` | Type A daily chunks (≈20–22 per fund) and Type B weekly chunks | Yes |
| `knowledge` | Type C paragraphs from `knowledge/*.md` (glossary, methodology, one page per fund) | Yes |
| `intents` | Type D example questions for 9 intents (fund names masked) | Yes |
| `run_log` | One entry per run per fund: `run_at`, `job`, `scheme_code`, `status`, `rows_added`, `message` | No (fixed zero vector, never searched) |

## Flow B – answering a question (`answer.py`)

The first step that decides the reply ends the process.

1. **Empty** question → "Please type a question about one of the tracked funds."
2. **Rule guardrails** (whole-word, before any embedding): prediction words → prediction refusal;
   advice words → advice refusal ("What does X invest in?" is a description, not advice).
3. **Intent**: the question (with fund names masked to "it") is embedded and compared with the
   intent examples; top 5 hits within 0.10 of the best are added up per intent. Best similarity
   below 0.45 → off-topic. A strong knowledge-paragraph match (≥ 0.55, better than any intent)
   or a "what does X invest in" question → knowledge.
4. **Fund**: alias words ("mid cap", "defence", "debt", …) → "all funds" words → the closest fund
   knowledge page (≥ 0.50 and ≥ 0.05 ahead of every other fund) → the fund selected in the UI.
5. **Period** (regex): today → 1, week → 7, fortnight → 14, N days → N, month → 30, none → 7; over 30 → refusal.
6. **Threshold** (regex): "2%" / "2 percent"; outside 0.1–10 → refusal; none → the UI's threshold.
7. **Exact records** via `get_daily_records()`; 8. **Decimal maths** in `calculations.py`;
9. **Knowledge** questions get the best paragraph and its source file, or "I don't have an explanation for that yet.";
10. **Reply** from fixed templates (`responder.py`), with date range, calculation object and disclaimer.

## API (`backend/api.py`, FastAPI)

| Endpoint | Returns |
|---|---|
| `GET /api/health` | `{"status": "ok"}` (wakes the server) |
| `GET /api/overview?threshold=1.0` | Per fund: identity, latest NAV, 1/7/30-day changes, sparkline, days over threshold; recent big moves |
| `GET /api/funds/{code}?period=7&threshold=1.0` | Fund detail: change, 30-day series, risk, alerts, ledger |
| `GET /api/funds/{code}/csv` | CSV: `nav_date, nav, daily_change_pct` |
| `GET /api/compare` | Indexed series (start = 100) and the comparison table, in fixed fund order |
| `POST /api/ask` | The reply object (kind, question_type, scheme_codes, blocks, calculation, parser, disclaimer); 20 per minute per IP |
| `GET /api/status` | Latest 14 runs from `run_log`, next run times, data source |
| `GET /api/snapshot` | The landing page's data, built live (same shape as `snapshot.json`) |

Every number is returned twice: an exact string for logic and a `*_display` string the website
shows as is. Unknown fund → `404 {"error": {"code": "fund_not_found", "message": "NAVWatch tracks 5 funds, and {code} isn't one of them."}}`.
CORS allows `http://localhost:3000` and the deployed site (`NAVWATCH_FRONTEND_ORIGIN`).

## Website (`frontend/`, Next.js)

Pages: `/` (landing), `/app` (overview), `/app/fund/[code]`, `/app/compare`, `/app/ask`,
`/app/status`, `/methodology`, 404; plus a ⌘K command palette and an Ask drawer. It calls only the
API above and shows only `*_display` values – it never calculates. When the API is asleep or
unreachable it shows last night's `snapshot.json` / `app-snapshot.json`, written by the scheduler.

## Deployment

```mermaid
flowchart LR
    GH[GitHub Actions<br/>nightly.yml 23:30 + 09:00 IST] -->|commits data/chroma + snapshots| REPO[(GitHub repo)]
    REPO -->|auto-deploy| RENDER[Render: FastAPI<br/>reads data/chroma]
    REPO -->|auto-deploy| VERCEL[Vercel: Next.js]
    VERCEL -->|NEXT_PUBLIC_API_URL| RENDER
```

The hosted API runs read-only (`NAVWATCH_READ_ONLY=1`); GitHub Actions is the only writer.
