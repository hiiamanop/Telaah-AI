import { getMarketMetrics, type MarketMetricItem } from "./market-metrics";

/**
 * A small, liquid, cross-sector starter universe. This is used only when the
 * user asks for ideas without naming a ticker or sector. It is deliberately
 * bounded: a live scan of the full exchange is too slow for a chat turn.
 */
export const STARTER_UNIVERSE = [
  "BBCA",
  "BBRI",
  "TLKM",
  "ASII",
  "ANTM",
  "ADRO",
];

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = Number(process.env.STOCK_IDEAS_TIMEOUT_MS || 6000);
let cachedMessage: { at: number; text: string } | null = null;

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), timeoutMs)),
  ]);
}

const STARTER_SECTORS: Record<string, string> = {
  BBCA: "Perbankan",
  BBRI: "Perbankan",
  TLKM: "Telekomunikasi",
  ASII: "Otomotif & konglomerat",
  ANTM: "Pertambangan",
  ADRO: "Energi",
  ICBP: "Konsumer",
  CTRA: "Properti",
  AKRA: "Energi & distribusi",
  MIKA: "Kesehatan",
};

function sectorFor(item: MarketMetricItem): string {
  if (item.sector && item.sector !== "Umum") return item.sector;
  return STARTER_SECTORS[item.symbol] ?? item.subSector ?? "Lintas sektor";
}

function formatRupiah(value: number): string {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

function formatFlow(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "N/A";
  const abs = Math.abs(value);
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  if (abs >= 1e12) return `${sign}Rp ${(abs / 1e12).toFixed(1)} T`;
  if (abs >= 1e9) return `${sign}Rp ${(abs / 1e9).toFixed(0)} M`;
  return `${sign}Rp ${Math.round(abs / 1e6)} jt`;
}

/**
 * Transparent screening score. It rewards cheaper valuation, healthy
 * momentum, positive foreign flow, and liquidity; it penalizes overextended
 * RSI or a one-day spike. This is a research shortlist, not a recommendation.
 */
export function scoreStockIdea(item: MarketMetricItem): number {
  let score = 0;

  if (item.pe !== null && item.pe > 0) {
    score += item.pe <= 12 ? 25 : item.pe <= 20 ? 20 : item.pe <= 30 ? 12 : 5;
  }
  if (item.pb !== null && item.pb > 0) {
    score += item.pb <= 1.5 ? 20 : item.pb <= 2.5 ? 15 : item.pb <= 4 ? 8 : 3;
  }
  if (item.rsi !== null) {
    score +=
      item.rsi >= 40 && item.rsi <= 65
        ? 15
        : item.rsi >= 30 && item.rsi < 40
          ? 10
          : item.rsi > 65 && item.rsi <= 75
            ? 8
            : item.rsi < 30
              ? 6
              : 2;
  }
  score += item.trend === "Bullish" ? 15 : item.trend === "Neutral" ? 10 : 3;
  if (item.flow5d !== null) {
    score += item.flow5d > 0 ? 15 : item.flow5d === 0 ? 5 : 0;
  }
  score +=
    item.marketCap >= 100e12
      ? 10
      : item.marketCap >= 20e12
        ? 7
        : item.marketCap >= 5e12
          ? 4
          : 1;

  if (item.rsi !== null && item.rsi > 78) score -= 8;
  if (item.dailyChangePct > 8) score -= 5;

  return Math.max(0, Math.min(100, score));
}

function pickDiversified(
  ranked: MarketMetricItem[],
  limit: number
): MarketMetricItem[] {
  const picked: MarketMetricItem[] = [];
  const sectors = new Set<string>();

  for (const item of ranked) {
    if (picked.length >= limit) break;
    const sector = sectorFor(item);
    if (sectors.has(sector) && picked.length < limit - 1) continue;
    picked.push(item);
    sectors.add(sector);
  }

  for (const item of ranked) {
    if (picked.length >= limit) break;
    if (!picked.some((existing) => existing.symbol === item.symbol)) {
      picked.push(item);
    }
  }
  return picked;
}

function buildLines(
  selected: MarketMetricItem[],
  scores: Map<string, number>
): string {
  const lines = [
    "Ini **watchlist awal lintas sektor**, bukan rekomendasi beli/jual. Aku saring dari emiten likuid berdasarkan valuasi, momentum, foreign flow, dan ukuran.",
    "",
  ];

  selected.forEach((item, index) => {
    const score = scores.get(item.symbol) ?? 0;
    const sector = sectorFor(item);
    lines.push(
      `${index + 1}. **${item.symbol}** — ${sector} · skor ${score}/100`,
      `   ${item.name} · ${formatRupiah(item.lastPrice)} · PER ${
        item.pe ? `${item.pe.toFixed(1)}x` : "N/A"
      } · PBV ${item.pb ? `${item.pb.toFixed(2)}x` : "N/A"} · RSI ${
        item.rsi ? item.rsi.toFixed(1) : "N/A"
      } · tren ${item.trend} · foreign flow 5D ${formatFlow(item.flow5d)}`
    );
  });

  const best = selected[0];
  if (best) {
    lines.push(
      "",
      `Skornya transparan: valuasi lebih murah, momentum sehat, flow positif, dan likuiditas tinggi menaikkan skor. Skor ini **bukan target harga** dan bukan ajakan beli.`,
      "",
      `Kalau kamu punya preferensi sektor, profil risiko, atau horizon, sebutkan — nanti aku persempit. Mau aku telaah salah satu? Tulis \`Analisis ${best.symbol}\`.`
    );
  }

  return lines.join("\n");
}

export async function buildStockIdeasMessage(): Promise<string> {
  if (cachedMessage && Date.now() - cachedMessage.at < CACHE_TTL_MS) {
    return cachedMessage.text;
  }

  try {
    const metrics = await withTimeout(
      getMarketMetrics(STARTER_UNIVERSE, { includeFlow: true }),
      FETCH_TIMEOUT_MS,
      [] as MarketMetricItem[]
    );
    const valid = metrics.filter(
      (item) =>
        item.lastPrice > 0 &&
        (item.pe !== null || item.pb !== null || item.marketCap > 0)
    );

    if (valid.length < 3) {
      return [
        "Aku belum bisa menarik data watchlist dengan lengkap saat ini.",
        "",
        "Beberapa emiten likuid yang bisa kamu pilih: **BBCA, BBRI, TLKM, ASII, ANTM**.",
        "Tulis misalnya `Analisis BBCA` untuk memulai telaah penuh.",
      ].join("\n");
    }

    const scores = new Map(
      valid.map((item) => [item.symbol, scoreStockIdea(item)])
    );
    const ranked = [...valid].sort(
      (left, right) =>
        (scores.get(right.symbol) ?? 0) - (scores.get(left.symbol) ?? 0) ||
        right.marketCap - left.marketCap
    );
    const selected = pickDiversified(ranked, 4);

    cachedMessage = { at: Date.now(), text: buildLines(selected, scores) };
    return cachedMessage.text;
  } catch {
    return [
      "Aku belum bisa menarik data watchlist dengan lengkap saat ini.",
      "",
      "Beberapa emiten likuid yang bisa kamu pilih: **BBCA, BBRI, TLKM, ASII, ANTM**.",
      "Tulis misalnya `Analisis BBCA` untuk memulai telaah penuh.",
    ].join("\n");
  }
}
