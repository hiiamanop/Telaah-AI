/**
 * Web fetcher and live news retrieval for screenshots containing partial articles,
 * news headlines, or external URLs.
 *
 * URL fetches go through safeFetchText, which blocks private/loopback hosts,
 * validates redirects, caps response size, and applies a timeout.
 */
import { safeFetchText } from "@/lib/security/safe-fetch";

export async function fetchArticleFromUrl(url: string): Promise<string | null> {
  try {
    const cleaned = await safeFetchText(url);
    return cleaned
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
      .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, " ")
      .replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, " ")
      .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 3500);
  } catch (err) {
    console.warn("Failed to fetch article URL:", err);
    return null;
  }
}

export async function searchLiveWebNews(
  headlineOrQuery: string,
  ticker?: string | null
): Promise<string | null> {
  try {
    const cleanQuery = [ticker, headlineOrQuery]
      .filter(Boolean)
      .join(" ")
      .replace(/[^\w\s-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleanQuery) return null;

    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQuery + " saham IDX")}`;
    const html = await safeFetchText(url, { truncateChars: 80_000 });
    const snippets: string[] = [];
    const snippetRegex = /<a class="result__snippet[^>]*>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = snippetRegex.exec(html)) !== null && snippets.length < 4) {
      const cleanSnippet = match[1].replace(/<[^>]+>/g, "").trim();
      if (cleanSnippet) snippets.push(cleanSnippet);
    }

    if (snippets.length === 0) return null;

    return snippets.map((s, idx) => `${idx + 1}. ${s}`).join("\n");
  } catch (err) {
    console.warn("Failed to search live web news:", err);
    return null;
  }
}
