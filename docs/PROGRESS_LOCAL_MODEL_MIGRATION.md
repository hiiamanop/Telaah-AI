# Progress: Local Model Migration

Last updated: 2026-12-05 23:50 WIB

Status: local chat and hosted embeddings are working in evaluation and the web app image has been rebuilt. The branch is not merged to `main` yet.

---

## 1. Objective

Replace the paid OpenRouter synthesis path with:

- local chat on the Linux PC (`webos`)
- high-quality hosted embeddings via OpenCode Go

while keeping the RAG pipeline, grounding, and evaluation usable.

---

## 2. Infrastructure state

| Component | State |
|---|---|
| Host | `webos`, 100.89.13.81 |
| Repo path | `/home/ahmad/workspace/Telaah-AI` |
| Git branch | `fix/cli-process-exit` |
| Last commit | `bc2050e` (`fix: set local model context window`) |
| GPU | AMD RX 7600 8GB, ROCm detected as `gfx1102` |
| Ollama | user-space install at `~/.local/ollama`, running as a background process |
| Ollama models | `qwen3:8b` |
| Ollama context | 16384 |
| Ollama runtime | 7.8GB, roughly 92% GPU / 8% CPU |
| Embedding provider | OpenCode Go `qwen3-embedding-8b` |
| Embedding dimensions | 4096 |
| Qdrant document collection | `telaah_document_chunks`, 2,529 points, 4096 dims |
| BM25 sparse snapshot | `data/rag_index/bm25.json`, 2,529 chunks |
| App image | rebuilt from `bc2050e` |
| Podman pod | `telaah-pod` running: app, scraper, Redis, Qdrant, tunnel |

The web app container is using the new provider code. `/api/health` reports documents `ok` with 2,529 chunks. Health is `degraded` because:

- the report semantic-cache collection was deleted for the migration and will be recreated on first analysis;
- the Stockbit session is expired.

---

## 3. Configuration changes

The server `.env` now contains (values omitted):

```env
LLM_PROVIDER=local
LLM_API_STYLE=ollama
LLM_BASE_URL=http://host.containers.internal:11434
LLM_API_KEY=ollama
LLM_MODEL=qwen3:8b
LLM_CONTEXT_LENGTH=16384
LLM_TIMEOUT_MS=300000

OPENCODE_GO_API_KEY=
EMBEDDING_PROVIDER=opencode-go
EMBEDDING_BASE_URL=https://opencode.ai/inference/go/openai/v1
EMBEDDING_MODEL=qwen3-embedding-8b
EMBEDDING_DIMENSIONS=4096
EMBEDDING_VERSION=opencode-go-qwen3-embedding-8b-4096
EMBEDDING_TIMEOUT_MS=60000
```

Notes:

- `OPENCODE_GO_API_KEY` is filled on the server and must never be committed.
- `.env` is mode `0600`.
- Backups of `.env` exist on the server with timestamp suffixes.
- The old OpenRouter key remains in `.env` but is expired and unused; fallback is disabled.

---

## 4. Code changes

Commits on `fix/cli-process-exit`:

| Commit | Purpose |
|---|---|
| `3287375` | CLI lock and failed-sample capture |
| `5441999` | refreshed fixture baseline |
| `99b752d` | local Ollama provider + configurable embeddings |
| `6ea20bf` | read embedding dimensions at runtime |
| `81708f2` | timeout embedding and LLM requests |
| `bc2050e` | local model context window (`num_ctx`) |

Key behavior:

- Local chat uses native Ollama `/api/chat` with `think: false` and `format: "json"`.
- Embeddings use an OpenAI-compatible endpoint and `dimensions`.
- Query embeddings for Qwen3 models get an instruction prefix; document embeddings do not.
- Qdrant vector sizes are resolved at runtime from `EMBEDDING_DIMENSIONS`.
- Report cache payloads include `embeddingVersion`.
- CLI scripts have a lock, explicit exit, and request timeouts.

Tests at last run: **67 test files, 308 tests passing**.
Typecheck: clean.
Lint: 0 errors.
Build: app image build succeeded.

---

## 5. Evaluation results

These runs use the local chat model and the new embeddings unless noted.

| Eval | Result | Notes |
|---|---:|---|
| Document retrieval | 6/12 (50%) | Same as the previous embedding baseline |
| Valuation | 2/4 (50%) | retrieval 100%, grounding 100%, citation 100%, context 79.2% |
| Technical | 4/4 (100%) | all passed |
| Financial fact | 6/8 (75%) | retrieval 100%, context 95.8%, grounding 98.2%, citation 100% |

Subtotal of the three analysis categories: **12/16 (75%)**.

Latency:

- about 56–59 seconds per analysis question;
- financial_fact batch: 470 seconds for 8 questions.

Cost:

- local chat: 0;
- OpenCode Go embeddings: covered by the Go allowance in the test requests.

### Remaining eval failures

**Document retrieval**

- BBCA `margin`, `governance`, and `segment` are not in the top 5.
- TLKM strategy/prospect content is not present in the indexed documents.
- BUMI news questions have no `kind: news` document indexed.

**Analysis**

- `fin-bumi-cashflow`: context coverage 66.7%; cash-flow fields missing.
- `fin-goto-loss`: numeric grounding 85.7%; the number `1,73` is ungrounded.
- Historical valuation is missing for BBRI and BBCA, lowering context coverage.

---

## 6. Bugs found and fixed

1. CLI scripts did not exit, leaving containers alive.
2. Concurrent index/eval runs overwrote the BM25 snapshot and latest reports; added a lock.
3. Vector size was read at module load before CLI `.env` loading; moved to runtime.
4. Embedding and LLM requests had no timeout and could hang forever.
5. Ollama defaulted to a 4096-token context; the synthesis context needs more.
6. A stealth Chromium crash in the scraper caused 502s; restarting the scraper fixed it.
7. Qdrant collections created with 1536 dims blocked 4096-dimension embeddings; collections were deleted and rebuilt.

---

## 7. Open tasks for the next session

1. Inspect `fin-goto-loss` sample for the ungrounded `1,73`.
2. Inspect `fin-bumi-cashflow` context; decide whether the fields are a provider gap or a context-contract gap.
3. Improve document coverage:
   - add a BUMI news/press-release document;
   - add TLKM strategy/prospect content;
   - evaluate chunking and metadata for the BBCA margin/governance/segment misses.
4. Run the remaining eval categories in batches:
   - flow
   - event
   - harmonic_knowledge
   - provider_lag
   - out_of_scope / prompt_injection
5. Evaluate rerank options:
   - current heuristic;
   - feature-based LTR;
   - small cross-encoder 0.6B;
   - do not use an 8B reranker on the RX 7600.
6. Decide whether to re-create and re-ingest the harmonic knowledge collection.
7. Merge/PR `fix/cli-process-exit` into `main`.
8. Make Ollama durable:
   - currently a user-space background process;
   - add a `systemd --user` unit or a Podman service.
9. Add periodic monitoring for:
   - Ollama process;
   - Qdrant document count/version;
   - scraper health;
   - `/api/health`.

---

## 8. Resume commands

Check state:

```bash
ssh webos
cd /home/ahmad/workspace/Telaah-AI

podman ps --format 'table {{.Names}}\t{{.Status}}'
curl -sS http://127.0.0.1:3000/api/health
~/.local/ollama/bin/ollama ps
```

If Ollama is not running:

```bash
mkdir -p ~/.ollama
nohup env \
  OLLAMA_HOST=0.0.0.0:11434 \
  OLLAMA_NUM_PARALLEL=1 \
  OLLAMA_MAX_LOADED_MODELS=1 \
  OLLAMA_KEEP_ALIVE=5m \
  ~/.local/ollama/bin/ollama serve \
  > ~/.ollama/ollama.log 2>&1 &
```

Run one local analysis question:

```bash
podman run --rm --pod telaah-pod \
  -v "$PWD/scripts:/app/scripts:Z,ro" \
  -v "$PWD/src:/app/src:Z,ro" \
  -v "$PWD/tsconfig.json:/app/tsconfig.json:Z,ro" \
  -v "$PWD/.env:/app/.env:Z,ro" \
  -v "$PWD/data:/app/data:Z" \
  -v "$PWD/docs:/app/docs:Z" \
  -w /app telaah-ai:local \
  ./node_modules/.bin/tsx scripts/eval.ts --live --id=val-bbca-per-pbv --save-samples
```

Run the document evaluation:

```bash
podman run --rm --pod telaah-pod \
  -v "$PWD/scripts:/app/scripts:Z,ro" \
  -v "$PWD/src:/app/src:Z,ro" \
  -v "$PWD/tsconfig.json:/app/tsconfig.json:Z,ro" \
  -v "$PWD/.env:/app/.env:Z,ro" \
  -v "$PWD/data:/app/data:Z" \
  -v "$PWD/docs:/app/docs:Z" \
  -w /app telaah-ai:local \
  ./node_modules/.bin/tsx scripts/eval-documents.ts --live
```

Rebuild and redeploy the web app after code changes:

```bash
podman build -t telaah-ai:local .
./deploy/podman/up.sh
```

---

## 9. Caveats

- The app image and repository are on the feature branch, not `main`.
- `qwen3:8b` uses nearly the full 8GB VRAM; 16k context spills a small part to CPU.
- The report semantic-cache collection will be created lazily on the first analysis.
- The harmonic knowledge collection was deleted and needs re-ingestion if the feature is used.
- The Stockbit session is expired; flow/insider data stays partial until re-login.
- The scraper's stealth Chromium can crash; restart `telaah-scraper` if announcements return 502.
- Live eval is intentionally manual; it is not part of CI.
