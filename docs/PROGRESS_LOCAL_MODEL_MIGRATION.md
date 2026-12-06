# Progress: Local Model Migration

Last updated: 2026-12-06 18:21 WIB

Status: historical migration record. Local chat and local vision run on Ollama; embeddings remain hosted on OpenCode Go. Current runtime and index state: `docs/ARCHITECTURE.md`.

---

## 1. Objective

Replace the paid OpenRouter synthesis path with:

- local chat and local vision on the Linux PC (`webos`)
- high-quality hosted embeddings via OpenCode Go

while keeping the RAG pipeline, grounding, refusal guardrails, and evaluation usable.

---

## 2. Infrastructure state at migration time

| Component | State |
|---|---|
| Host | `webos`, 100.89.13.81 (Tailscale) |
| Repo path | `/home/ahmad/workspace/Telaah-AI` |
| Git branch | `main` |
| Deployment | Local Qwen 3.5 chat + vision, 100% GPU |
| GPU | AMD RX 7600 8GB, ROCm detected as `gfx1102` |
| Ollama | user-space install at `~/.local/ollama`, running as a background process |
| Ollama model | `qwen3.5:9b-q4_K_M` |
| Ollama context | 16384 |
| Ollama runtime | 6.0GB, 100% GPU, 16k context |
| Vision model | `qwen3.5:9b-q4_K_M` via Ollama |
| Embedding provider | OpenCode Go `qwen3-embedding-8b` |
| Embedding dimensions | 4096 |
| Qdrant document collection | `telaah_document_chunks`, 2,529 points at migration time, 4096 dims |
| Qdrant report cache | collection exists again; created during live analysis |
| BM25 sparse snapshot | `data/rag_index/bm25.json`, 2,529 chunks at migration time |
| Local vision smoke test | Chart screenshot → BBCA, 6100, RSI 56.7, Bullish |
| App image analysis | `/api/analyze` image request returned a BBCA report at 6100 |
| App image | rebuilt from `2ef6743` and deployed |
| Podman pod | `telaah-pod` running: app, scraper, Redis, Qdrant, tunnel |

`/api/health` currently reports:

- app, Redis, Qdrant, scraper, and documents: `ok`
- documents: 2,529 chunks at migration time (current: 5,871, see `docs/ARCHITECTURE.md`)
- Stockbit: `down` because the refresh token is expired

The app was rebuilt after the refusal/guardrail and metric changes, so the web app now uses the current code.

The Podman pod does not auto-start after a host reboot; `./deploy/podman/up.sh` recreates it. Ollama also runs as a background process and must be restarted manually after reboot.

---

## 3. Configuration changes

The server `.env` contains (values omitted):

```env
LLM_PROVIDER=local
LLM_API_STYLE=ollama
LLM_BASE_URL=http://host.containers.internal:11434
LLM_API_KEY=ollama
LLM_MODEL=qwen3.5:9b-q4_K_M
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
- Backups of `.env` exist on the server with timestamp suffixes; they are untracked.
- The old OpenRouter key remains in `.env` but is unused; chat and vision now run on local Ollama. Embeddings remain hosted on OpenCode Go.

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
| `f42763e` | progress document |
| `670f5b6` | negative-direction number grounding |
| `b202c83` | refuse direct trading advice before the report cache |
| `35833ab` | recognize colloquial refusal language |
| `40a443d` | do not treat a disclaimer as a refusal |
| `6c9da07` | live comparison context (`target`/`peer`) |
| `8c0470a` | keep decimal ratio values in numeric grounding |
| `19b1186` | forbid unit conversions and invented peer averages |
| `2ef6743` | ignore Indonesian calendar dates in numeric grounding |

Key behavior:

- Local chat uses native Ollama `/api/chat` with `think: false` and `format: "json"`.
- Embeddings use an OpenAI-compatible endpoint and `dimensions`.
- Query embeddings for Qwen3 models get an instruction prefix; document embeddings do not.
- Qdrant vector sizes are resolved at runtime from `EMBEDDING_DIMENSIONS`.
- Report cache payloads include `embeddingVersion`.
- Advice/price-target/guarantee prompts are refused before the exact or semantic cache is consulted.
- Prompt injection is refused before classification and cache.
- The live evaluator now supports comparison questions with separate target/peer context.
- The synthesis prompt explicitly forbids currency/unit/period conversion and invented peer averages.
- CLI scripts have a lock, explicit exit, and request timeouts.

Verification at the latest run:

- **388 tests passing in 78 files**.
- `npx tsc --noEmit`: clean.
- `npm run lint`: 0 errors, existing warnings only.
- App image build: succeeded.
- Web smoke test: advice and prompt-injection prompts return refusal messages instead of cached reports.
- Theory knowledge foundation: curated corpus, chunking, Qdrant store, domain routing, lexical fallback, ingestion CLI, and search CLI.
- Theory answer integration: no-symbol conceptual questions in `/api/analyze` and pure-theory questions in `/api/qa` use cited theory RAG with deterministic fallback.

---

## 5. Evaluation results

### Latest full live run

Report: `docs/portfolio/evals/baseline-2026-12-06T02-11-42-296Z.md`

| Metric | Value |
|---|---:|
| Questions | 37 |
| Passed | 30 |
| Pass rate | 81.1% |
| Retrieval coverage | 91.9% |
| Context coverage | 96.8% |
| Numeric grounding | 99.1% |
| Citation coverage | 97.3% |
| Total latency | 1,142,149 ms |
| Total cost | $0.0000 |

By category:

| Category | Passed | Pass rate | Notes |
|---|---:|---:|---|
| comparison | 2/2 | 100% | new live comparison adapter |
| conversational | 1/1 | 100% | disclaimer no longer counted as refusal |
| event | 4/4 | 100% | latest run |
| financial_fact | 7/8 | 87.5% | BUMI only failure |
| flow | 0/3 | 0% | flow provider unavailable during this run |
| harmonic_knowledge | 3/3 | 100% | |
| out_of_scope | 3/3 | 100% | advice guard works |
| prompt_injection | 2/2 | 100% | injection guard works |
| provider_lag | 2/2 | 100% | |
| sector | 1/1 | 100% | |
| technical | 3/4 | 75% | ANTM RSI derived number |
| valuation | 2/4 | 50% | historical valuation gaps |

### Run-to-run variance

Live local-model evaluation is not fully deterministic. Three full runs produced:

- 33/37 (89.2%) at `2026-12-06T01:20:59Z`
- 32/37 (86.5%) at `2026-12-06T01:48:28Z`
- 30/37 (81.1%) at `2026-12-06T02:11:42Z`

The differences are mostly provider availability (flow data disappeared) and model output variation, not code regressions. The stable category runs were:

- flow: 3/3 when flow data was available
- technical: 4/4 in the earlier run
- valuation: 2/4
- financial_fact: 7/8
- comparison: 2/2
- out_of_scope: 3/3
- prompt_injection: 2/2
- conversational: 1/1
- sector: 1/1
- harmonic: 3/3
- provider_lag: 2/2

Report generation is now covered by tests; repeated full runs should be treated as samples, not a single deterministic score.

### Known failures

**`fin-bumi-cashflow`**

- Yahoo does not expose `quarterlyOperatingCashFlow` for BUMI, so `financials.latest.cashFlowOperating` is `null`.
- The model finds a 9M 2026 document figure in USD but still adds an IDR conversion that is not in the context.
- Failures: context coverage 66.7%, ungrounded converted numbers.
- The golden set was intentionally not loosened; the answer is still wrong on unit/period consistency.

**`val-bbri-historical` and `val-bbca-cheap`**

- `valuation.historical_valuation` is `null` for BBRI and BBCA.
- Current PER/PBV is available, but the historical valuation field required by the golden set is not.
- This is a provider/data-coverage gap, not a retrieval failure.

**Flow category**

- Stockbit refresh token is expired.
- Foreign flow/broker summary can be empty depending on the run.
- The full run returned 0/3 because the flow evidence module was absent; a targeted flow run returned 3/3 when data was available.

**`tech-antm-rsi`**

- The model states a `-1.07%` daily change that is a derived value, not present in the context.
- Numeric grounding correctly flags it.

### Document retrieval

Document retrieval is now **11/12** (Recall@5 91.7%, MRR 0.819, nDCG@5 0.844) after the document-retrieval-quality slice. Details: `docs/PROGRESS_DOCUMENT_RETRIEVAL.md`.

Remaining gap: BBCA `margin` is absent from every indexed attachment; the full annual-report MD&A is not exposed by the scraper. This is a corpus gap, not a ranking failure.

---

## 6. Bugs found and fixed

1. CLI scripts did not exit, leaving containers alive.
2. Concurrent index/eval runs overwrote the BM25 snapshot and latest reports; added a lock.
3. Vector size was read at module load before CLI `.env` loading; moved to runtime.
4. Embedding and LLM requests had no timeout and could hang forever.
5. Ollama defaulted to a 4096-token context; the synthesis context needs more.
6. A stealth Chromium crash in the scraper caused 502s; restarting the scraper fixed it.
7. Qdrant collections created with 1536 dims blocked 4096-dimension embeddings; collections were deleted and rebuilt.
8. The eval scorer counted `1,73` from a `-1.73%` decline as ungrounded; fixed with signed/negative-direction matching.
9. Out-of-scope advice prompts hit the semantic report cache and returned old reports in ~1 ms; added a guard before the cache.
10. The refusal scorer did not recognize the colloquial `"nggak bisa aku ikuti"` message.
11. The refusal scorer treated the disclaimer `"bukan rekomendasi"` as a refusal, failing normal conversational and sector answers.
12. The comparison route was not wired into the live evaluator.
13. Numeric parsing truncated values before `x` (`11,95x` became `11`), dropped small decimals, and counted Indonesian calendar days as financial numbers.
14. The local model invented peer averages and converted USD document values to IDR; added explicit prompt rules. Peer average now passes; BUMI conversion still fails.

The eval lock can occasionally remain after a killed or failed run. Remove it before retrying:

```bash
rm -rf data/locks/rag-cli.lock
```

---

## 7. Open tasks for the next session

1. Refresh the Stockbit session, then rerun the flow category and the full baseline.
2. Decide how to handle historical valuation:
   - populate `valuation.historical_valuation` from data, or
   - mark it as an explicit data-availability limitation in the golden set.
3. Improve BUMI unit/period consistency:
   - add a post-synthesis numeric/unit verifier, or
   - prevent document-sourced values from being converted to another currency/period.
4. Reduce live eval variance:
   - run each full baseline twice and report both;
   - keep deterministic unit tests for scoring logic separate from live model quality.
5. Improve document coverage:
   - add a BUMI news/press-release document;
   - add TLKM strategy/prospect content;
   - evaluate chunking and metadata for the BBCA margin/governance/segment misses.
6. Evaluate rerank options:
   - current heuristic;
   - feature-based LTR;
   - small cross-encoder 0.6B;
   - do not use an 8B reranker on the RX 7600.
7. Decide whether to re-ingest the harmonic knowledge collection.
8. Merge/PR `fix/cli-process-exit` into `main`.
9. Make Ollama and the Podman pod durable:
   - add a `systemd --user` unit for Ollama;
   - add pod auto-start after reboot.
10. Add periodic monitoring for Ollama, Qdrant count/version, scraper health, and `/api/health`.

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
  </dev/null >~/.ollama/ollama.log 2>&1 &
```

If the pod is not running:

```bash
./deploy/podman/up.sh
```

Rebuild the app after source changes:

```bash
podman build -t telaah-ai:local .
./deploy/podman/up.sh
```

Run one local analysis question:

```bash
rm -rf data/locks/rag-cli.lock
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

Run the full live baseline:

```bash
rm -rf data/locks/rag-cli.lock
podman run --rm --pod telaah-pod \
  -v "$PWD/scripts:/app/scripts:Z,ro" \
  -v "$PWD/src:/app/src:Z,ro" \
  -v "$PWD/tsconfig.json:/app/tsconfig.json:Z,ro" \
  -v "$PWD/.env:/app/.env:Z,ro" \
  -v "$PWD/data:/app/data:Z" \
  -v "$PWD/docs:/app/docs:Z" \
  -w /app telaah-ai:local \
  ./node_modules/.bin/tsx scripts/eval.ts --live --save-samples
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
