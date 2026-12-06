# AGENTS.md

## Project

Telaah 360 is an IDX equity research assistant. The app combines public market data (Yahoo Finance and IDX endpoints), local quantitative analysis, document RAG, and LLM synthesis. See `README.md` and `docs/ARCHITECTURE.md` for the product and runtime design.

## Commands

- Install dependencies: `npm install`
- Run the app: `npm run dev`
- Lint: `npm run lint`
- Typecheck and production build: `npm run build`
- Test suite: `npm test` (Vitest, `src/**/*.test.ts`)
- One test file: `npx vitest run path/to/file.test.ts`
- Offline evals: `npm run eval` and `npm run eval:docs`
- RAG index and search: `npm run rag:index` and `npm run rag:search`
- Python scraper tests use `unittest` under `scraper/tests`

## Layout

- `src/app`: Next.js App Router pages and `src/app/api/*` route handlers.
- `src/components`: shared UI, including `chart/`, `chat/`, and `retail/`.
- `src/lib`: domain logic. Important areas: `agent`, `quant`, `market`, `rag`, `vector`, `storage`, `security`, `bsjp`, `harmonic`, `portfolio`, `screener`, `sectors`, `telegram`, `terminal`, and `workspace`.
- `src/lib/**/__tests__`: unit tests for the domain modules.
- `scraper/`: Python IDX and Stockbit scrapers, with tests in `scraper/tests`.
- `scripts/`: eval, RAG indexing, and operational scripts.
- `docs/`: architecture, deployment, and research notes.

## Conventions

- TypeScript is strict. Use the `@/*` alias for imports from `src/`.
- Keep API routes thin; put reusable logic in `src/lib` and validate external input with Zod at the boundary.
- Treat third-party API and LLM output as untrusted data. Do not put it directly into SQL, shell commands, file paths, or raw HTML.
- Read secrets from environment variables. `.env` is local only; never commit `.env` files or API keys. Keep `.env.example` as placeholders.
- Preserve existing formatting and patterns. Avoid broad refactors that are unrelated to the task.
- If you change behavior described in `README.md` or `docs/`, update the matching documentation.
- For non-trivial changes, leave at least one runnable check (a focused test or assertion).

## Verification

Before reporting work as complete, run the narrowest relevant check and then the broader check when the change crosses modules:

- `npm run lint` for source changes.
- `npm test` or the relevant `npx vitest run <file>` for behavior changes.
- `npm run build` when routes, types, or bundling are affected.
