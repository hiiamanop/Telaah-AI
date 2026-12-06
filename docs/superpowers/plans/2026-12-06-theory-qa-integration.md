# Theory QA Integration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Answer pure theory questions inside `/api/qa` with cited theory RAG, while issuer-specific questions keep the existing report-grounded path.

**Architecture:** `/api/qa` loads the owner/session first, then checks `answerTheoryQuestion` for image-free questions. A theory hit appends the exchange to the session and returns the cited answer. The bank shortlist shortcut moves after the theory check so conceptual bank questions reach theory. Issuer references continue to use the report path.

**Tech Stack:** TypeScript, existing `/api/qa` session infrastructure, existing theory answer service, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Slice spec:** `docs/superpowers/specs/2026-12-06-theory-qa-slice-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Theory only for image-free, pure conceptual questions.
- Issuer references must not enter the theory path.
- Theory answers must carry citations.
- Session history must be appended exactly once.
- Existing report QA behavior remains unchanged for non-theory prompts.

## Review Focus

1. Theory question with active report returns a theory answer, not a report-specific answer.
2. Issuer-specific question still uses the report/model path.
3. Bank concept is not hijacked by the bank shortlist shortcut.
4. Theory path appends user and assistant messages to the server session.
5. Theory citation IDs are returned.
6. Image requests do not use the theory path.
7. No cross-session history leak.

---

### Task 1: Add theory branch to `/api/qa`

**Files:**
- Modify: `src/app/api/qa/route.ts`
- Test: `src/app/api/__tests__/qa-theory.test.ts`

**Interfaces:**
- Consumes: `answerTheoryQuestion`, `appendSessionMessages`, existing session loading.
- Produces: theory response with `answer`, `citations`, `sessionId`.

- [ ] **Step 1: Write failing tests**

Mock `answerTheoryQuestion` and the normal model. Assert:

- `"Apa itu RSI?"` returns the theory answer and citations; normal model is not called.
- `"Apa itu rasio perbankan?"` returns theory, not the bank shortlist.
- `"Harga BBCA sekarang?"` does not return a theory answer; normal report QA runs.
- the session contains the theory question and answer after the request.

- [ ] **Step 2: Run tests to verify failure**

```bash
npx vitest run src/app/api/__tests__/qa-theory.test.ts
```

Expected: FAIL because `/api/qa` never calls the theory service.

- [ ] **Step 3: Implement**

- Import `answerTheoryQuestion`.
- Move the bank shortlist shortcut after session setup and the theory check.
- If no images and `answerTheoryQuestion(question)` returns a value:
  - append the user and assistant exchange;
  - return `{ success: true, answer, citations, sessionId }`;
  - set the owner cookie.
- Otherwise continue the existing report path.
- Ensure the existing append happens once.

- [ ] **Step 4: Run tests**

```bash
npx vitest run src/app/api/__tests__/qa-theory.test.ts src/app/api/__tests__/qa-session.test.ts src/app/api/__tests__/routes.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/qa/route.ts src/app/api/__tests__/qa-theory.test.ts
git commit -m "feat: answer pure theory questions in qa"
```

---

### Task 2: Docs and verification

**Files:**
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/PROGRESS_LOCAL_MODEL_MIGRATION.md`

- [ ] **Step 1: Update status**

Mark pure theory QA as partial/implemented; note confirmed-symbol mixed theory+facts and theory UI/eval remain planned.

- [ ] **Step 2: Run checks**

```bash
npx vitest run src/app/api/__tests__/qa-theory.test.ts
npx tsc --noEmit
npm run lint
npm test
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add docs/ARCHITECTURE.md docs/PROGRESS_LOCAL_MODEL_MIGRATION.md
git commit -m "docs: document theory qa integration"
```
