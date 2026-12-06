# Theory Answer Integration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Answer conceptual theory questions through the theory RAG and local model, even when the user has not selected an issuer.

**Architecture:** A theory answer service routes conceptual questions, retrieves domain-scoped theory chunks, sends only those chunks to the local model with citation rules, and falls back to a deterministic source summary when the model fails. `/api/analyze` delegates no-symbol conceptual questions to this service before symbol confirmation/classification. Issuer-specific and confirmed-symbol flows remain unchanged.

**Tech Stack:** TypeScript, existing theory retrieval, existing local LLM dispatcher, Vitest.

**Spec:** `docs/ARCHITECTURE.md` sections 5.3 and 7.

## Global Constraints

- No new dependencies.
- Theory answers must not contain issuer prices, flow, or invented levels.
- Every answer must include one or more `theory_...` citations.
- Model failure must produce a deterministic, cited fallback answer.
- Empty theory results must produce a clear "belum tersedia" message, not a ticker request.
- Non-theory prompts must continue through the existing analysis path unchanged.
- Do not integrate confirmed-symbol `/api/qa` theory mixing in this slice.

## Review Focus

1. A theory question without a ticker must not ask for a ticker.
2. An issuer-fact question must not be answered from theory.
3. A theory answer must cite only retrieved theory chunks.
4. A model failure must not leak uncited claims.
5. Empty theory retrieval must not throw or hallucinate.
6. A confirmed-symbol analysis must not be replaced by theory.
7. No current price, issuer flow, or trading level may appear in theory answers.

---

### Task 1: Theory answer service

**Files:**
- Create: `src/lib/theory/answer.ts`
- Test: `src/lib/theory/__tests__/answer.test.ts`

**Interfaces:**
- Consumes: `routeTheoryQuery`, `retrieveTheoryKnowledge`, `TheorySearchHit`, `callOpenRouter`.
- Produces:
  - `TheoryAnswer`
  - `answerTheoryQuestion(question: string, options?: TheoryAnswerOptions): Promise<TheoryAnswer | null>`

- [ ] **Step 1: Write failing tests**

Assert:

- `routeTheoryQuery` false → `null`;
- technical/fundamental question returns an answer and citations;
- retrieved chunk evidence IDs appear in the answer;
- model failure returns a deterministic fallback containing the top source;
- empty retrieval returns a cited "belum tersedia" message without calling the model;
- prompt sent to the model contains no `Rp`, issuer ticker, or trading instruction.

Use a fake retrieval result and a mocked `callOpenRouter`/injected generator.

- [ ] **Step 2: Run tests to verify failure**

```bash
npx vitest run src/lib/theory/__tests__/answer.test.ts
```

Expected: FAIL because `answer.ts` does not exist.

- [ ] **Step 3: Implement the service**

Implement:

```ts
interface TheoryAnswer {
  answer: string;
  citations: string[];
  hits: TheorySearchHit[];
  usedFallback: boolean;
}

interface TheoryAnswerOptions {
  limit?: number;
  store?: TheoryStore;
  embed?: EmbeddingFn;
  generate?: (input: { systemPrompt: string; userPrompt: string }) => Promise<string>;
}
```

Rules:

- default limit 3;
- retrieve with `retrieveTheoryKnowledge`;
- if no hits: return `null` or a fixed "belum tersedia" answer with no citations; choose `null` so the normal no-symbol response can explain that theory is unavailable;
- model RAG prompt: formal Indonesian, answer only from sources, cite `[theory_...]`, no issuer facts/prices/targets, mention limitations;
- if model response lacks citations, append a `Sumber` block with retrieved evidence IDs;
- on model error, return a deterministic summary built from the top 2 chunks plus citations;
- `usedFallback` indicates model failure or missing citations.

- [ ] **Step 4: Run tests to verify pass**

```bash
npx vitest run src/lib/theory/__tests__/answer.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/theory/answer.ts src/lib/theory/__tests__/answer.test.ts
git commit -m "feat: add cited theory answer service"
```

---

### Task 2: Route no-symbol conceptual questions through theory

**Files:**
- Modify: `src/lib/agent/analysis-service.ts`
- Test: `src/app/api/__tests__/theory-route.test.ts`

**Interfaces:**
- Consumes: `answerTheoryQuestion`.
- Produces: `/api/analyze` returns `assistantMessage` for a matched theory question with no ticker.

- [ ] **Step 1: Write the failing route test**

Mock `answerTheoryQuestion` to return a cited answer. POST `{ prompt: "Apa itu RSI?" }` to `/api/analyze`; assert:

- status 200;
- `assistantMessage` contains the answer and `theory_` citation;
- no `needsConfirmation`;
- the existing no-symbol question still asks for a ticker when theory does not match.

- [ ] **Step 2: Run test to verify failure**

```bash
npx vitest run src/app/api/__tests__/theory-route.test.ts
```

Expected: FAIL because `/api/analyze` asks for a ticker.

- [ ] **Step 3: Integrate before classification**

In `runAnalysis`, after guards/harmonic/sector/conversational and only when `confirmedSymbol` is empty:

```ts
const theoryAnswer = await answerTheoryQuestion(prompt);
if (theoryAnswer) {
  return { type: "message", message: theoryAnswer.answer };
}
```

Do not call theory for `confirmedSymbol` requests.

- [ ] **Step 4: Run tests to verify pass**

```bash
npx vitest run src/app/api/__tests__/theory-route.test.ts src/app/api/__tests__/routes.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent/analysis-service.ts src/app/api/__tests__/theory-route.test.ts
git commit -m "feat: route conceptual questions to theory rag"
```

---

### Task 3: Documentation and verification

**Files:**
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/PROGRESS_LOCAL_MODEL_MIGRATION.md`

- [ ] **Step 1: Update status**

Mark theory answer integration as partial/implemented for `/api/analyze` no-symbol conceptual questions; note confirmed-symbol QA mixing and theory evaluation remain planned.

- [ ] **Step 2: Run full checks**

```bash
npx vitest run src/lib/theory/__tests__
npx tsc --noEmit
npm run lint
npm test
npm run build
```

Expected: all pass.

- [ ] **Step 3: Commit**

```bash
git add docs/ARCHITECTURE.md docs/PROGRESS_LOCAL_MODEL_MIGRATION.md
git commit -m "docs: document theory answer integration"
```

---

## Execution Handoff

This slice does not add a theory UI, theory eval golden set, or confirmed-symbol QA mixing. Those remain follow-ups.
