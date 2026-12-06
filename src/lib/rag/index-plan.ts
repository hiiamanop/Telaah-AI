export const DEFAULT_DOCUMENT_SYMBOLS = [
  "BBCA",
  "TLKM",
  "BUMI",
  "GOTO",
  "ADRO",
] as const;

export interface DocumentIndexPlanInput {
  symbol?: string;
  symbols?: string[];
  all: boolean;
  rebuild: boolean;
}

export interface DocumentIndexPlan {
  symbols: string[];
  error?: string;
}

/**
 * A rebuild deletes the whole dense collection, so it is only allowed with
 * `--all`. Incremental runs may target one symbol or a comma-separated subset.
 */
export function resolveDocumentIndexPlan(
  input: DocumentIndexPlanInput
): DocumentIndexPlan {
  const symbols = input.all
    ? [...DEFAULT_DOCUMENT_SYMBOLS]
    : input.symbols && input.symbols.length > 0
      ? [
          ...new Set(
            input.symbols
              .map((value) => value.trim().toUpperCase())
              .filter(Boolean)
          ),
        ]
      : input.symbol
        ? [input.symbol.trim().toUpperCase()]
        : [];

  if (symbols.length === 0) {
    return { symbols: [], error: "No symbol supplied." };
  }
  if (input.rebuild && !input.all) {
    return {
      symbols,
      error:
        "Use --all with --rebuild; rebuilding a subset would drop the rest of the corpus.",
    };
  }
  return { symbols };
}
