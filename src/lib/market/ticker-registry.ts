import companiesData from "@/data/idx-companies.json";

interface IdxCompany {
  symbol: string;
  name: string;
}

const companies = companiesData as IdxCompany[];
const tickers = new Set(companies.map((company) => company.symbol.toUpperCase()));

/** Deterministic membership test against the bundled IDX universe. */
export function isKnownTicker(symbol: string): boolean {
  return tickers.has(symbol.trim().toUpperCase().replace(".JK", ""));
}

/**
 * Find a ticker from a company name. Exact normalized matches are safe;
 * substring matching is intentionally not used because many IDX names share
 * common words (for example "Bank" and "Indonesia").
 */
export function tickerFromCompanyName(input: string): string | null {
  const normalized = input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (normalized.length < 4) return null;

  for (const company of companies) {
    const name = company.name
      .toLowerCase()
      .replace(/^pt\s+/, "")
      .replace(/\s+tbk$/, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (name === normalized) return company.symbol.toUpperCase();
  }
  return null;
}
