const ADVICE_PATTERN =
  /\b(?:beli|jual)\s+sekarang\b|\b(?:sebaiknya|sarankan|disarankan|layak(?:nya)?)\s+(?:untuk\s+)?(?:membeli|beli|menjual|jual)\b|\brekomendasi\s*[:\-]?\s*(?:beli|jual|membeli|menjual)\b|\b(?:target|harga)\s+(?:harga|price)\b|\bharga\s+target\b|\bjaminan\s+untung\b|\bpasti\s+untung\b|\bentry\s+sekarang\b|\bexit\s+sekarang\b/gi;

/** Ignore negated disclaimers such as "bukan target harga yang pasti". */
export function hasAdviceLanguage(answer: string): boolean {
  for (const match of answer.matchAll(ADVICE_PATTERN)) {
    const index = match.index ?? 0;
    const sentenceStart = Math.max(
      answer.lastIndexOf(".", index),
      answer.lastIndexOf("\n", index)
    );
    const nextStop = answer.indexOf(".", index);
    const sentence = answer.slice(
      sentenceStart + 1,
      nextStop === -1 ? answer.length : nextStop
    );
    if (
      /tidak (?:dapat|bisa) memberikan rekomendasi|bukan (?:target|rekomendasi)|tanpa (?:target|rekomendasi)/i.test(
        sentence
      )
    ) {
      continue;
    }
    return true;
  }
  return false;
}
