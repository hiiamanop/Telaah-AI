import type { CompanyIntelligenceReport } from "@/lib/agent/types";
import { callOpenRouter } from "@/lib/agent/openrouter";
import { extractNumericTokens, numericGrounding } from "@/lib/eval/metrics";
import { hasAdviceLanguage } from "./advice";
import type { TheorySearchHit } from "./types";

export interface MixedFactSource {
  id: string;
  label: string;
  text: string;
}

export interface MixedAnswerDiagnostics {
  unknownCitations: string[];
  citedTheory: string[];
  citedFacts: string[];
  ungroundedNumbers: string[];
  advice: boolean;
  hasNumbers: boolean;
}

export interface MixedAnswer {
  answer: string;
  citations: string[];
  theoryCitations: string[];
  factCitations: string[];
  usedFallback: boolean;
  fallbackReason?: "empty" | "validation_failed" | "generate_error";
  diagnostics?: MixedAnswerDiagnostics;
}

export interface MixedAnswerOptions {
  question: string;
  report: CompanyIntelligenceReport;
  theoryHits: TheorySearchHit[];
  generate?: (input: {
    systemPrompt: string;
    userPrompt: string;
  }) => Promise<string>;
}

const SYSTEM_PROMPT = `Anda adalah analis riset Telaah 360. Jawab pertanyaan campuran yang menggabungkan fakta emiten dengan teori pasar modal.

ATURAN WAJIB:
1. Fakta emiten HANYA boleh berasal dari "Sumber Fakta". Teori HANYA boleh berasal dari "Sumber Teori".
2. Setiap angka emiten harus disalin dari Sumber Fakta dan disitasi dengan id fakta, misalnya [ev_technical] atau [doc_...].
3. Setiap klaim teori harus disitasi dengan id teori, misalnya [theory_...].
4. JANGAN menyebut angka contoh dari teori. Teori hanya untuk definisi, interpretasi, asumsi, dan batas.
5. Jangan mengonversi mata uang, satuan, atau periode. Salin persis dari Sumber Fakta.
6. Jangan memberikan rekomendasi beli/jual, target harga, atau jaminan hasil.
7. Gunakan HANYA id yang muncul persis di Sumber Fakta/Sumber Teori. Jangan mengarang id.
8. Jika angka tidak yakin berasal dari Sumber Fakta, jangan tulis angka; jelaskan secara kualitatif.
9. Jika bukti tidak cukup, katakan bagian yang belum tersedia.
10. Jawab ringkas 2-4 paragraf dalam bahasa Indonesia formal.`;

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function numberText(
  value: unknown,
  options: { digits?: number; suffix?: string } = {}
): string | null {
  const parsed = finite(value);
  if (parsed === null) return null;
  return `${parsed.toLocaleString("id-ID", {
    maximumFractionDigits: options.digits ?? 2,
  })}${options.suffix ?? ""}`;
}

function evidenceId(
  report: CompanyIntelligenceReport,
  module: string,
  fallback: string
): string {
  return (
    report.evidenceRecords?.find((record) => record.module === module)?.id ??
    fallback
  );
}

export function buildMixedFactSources(
  report: CompanyIntelligenceReport
): MixedFactSource[] {
  const sources: MixedFactSource[] = [];
  const add = (label: string, text: string | null, id: string) => {
    if (text && text.trim()) sources.push({ id, label, text: text.trim() });
  };

  const overview = report.overview;
  if (overview) {
    add(
      "Profil emiten",
      [
        overview.sector ? `Sektor: ${overview.sector}` : null,
        overview.sub_sector ? `Subsektor: ${overview.sub_sector}` : null,
        numberText(overview.market_cap, { digits: 0 })
          ? `Kapitalisasi pasar: Rp ${numberText(overview.market_cap, {
              digits: 0,
            })}`
          : null,
      ]
        .filter(Boolean)
        .join("; "),
      evidenceId(report, "overview", "ev_mixed_overview")
    );
  }

  const technical = report.technical;
  if (technical) {
    add(
      "Fakta teknikal",
      [
        numberText(technical.lastPrice, { digits: 0 })
          ? `Harga terakhir: Rp ${numberText(technical.lastPrice, {
              digits: 0,
            })}`
          : null,
        technical.lastDate ? `Tanggal: ${technical.lastDate}` : null,
        numberText(technical.dailyReturnPct, { digits: 2 })
          ? `Return harian: ${numberText(technical.dailyReturnPct, {
              digits: 2,
              suffix: "%",
            })}`
          : null,
        numberText(technical.rsi14, { digits: 2 })
          ? `RSI: ${numberText(technical.rsi14, { digits: 2 })}`
          : null,
        numberText(technical.sma20, { digits: 2 })
          ? `SMA cepat: ${numberText(technical.sma20, { digits: 2 })}`
          : null,
        numberText(technical.sma50, { digits: 2 })
          ? `SMA lambat: ${numberText(technical.sma50, { digits: 2 })}`
          : null,
        numberText(technical.volume?.lastVolume, { digits: 0 })
          ? `Volume terakhir: ${numberText(technical.volume.lastVolume, {
              digits: 0,
            })}`
          : null,
        numberText(technical.volume?.relativeVolume, { digits: 2 })
          ? `Volume relatif: ${numberText(technical.volume.relativeVolume, {
              digits: 2,
              suffix: "x",
            })}`
          : null,
        typeof technical.trendAssessment === "string"
          ? `Tren: ${technical.trendAssessment}`
          : null,
      ]
        .filter(Boolean)
        .join("; "),
      evidenceId(report, "technical", "ev_mixed_technical")
    );
  }

  const valuation = report.valuation;
  if (valuation) {
    add(
      "Fakta valuasi",
      [
        numberText(valuation.current_pe, { digits: 1 })
          ? `PER: ${numberText(valuation.current_pe, {
              digits: 1,
              suffix: "x",
            })}`
          : null,
        numberText(valuation.current_pb, { digits: 2 })
          ? `PBV: ${numberText(valuation.current_pb, {
              digits: 2,
              suffix: "x",
            })}`
          : null,
        numberText(valuation.current_ps, { digits: 2 })
          ? `PS: ${numberText(valuation.current_ps, {
              digits: 2,
              suffix: "x",
            })}`
          : null,
        valuation.multipleBasis ? `Dasar: ${valuation.multipleBasis}` : null,
      ]
        .filter(Boolean)
        .join("; "),
      evidenceId(report, "valuation", "ev_mixed_valuation")
    );
  }

  const financials = report.financials;
  const latest = financials?.latest;
  if (latest) {
    add(
      "Fakta keuangan",
      [
        financials.latestPeriodDate
          ? `Periode: ${financials.latestPeriodDate}`
          : null,
        numberText(latest.revenue, { digits: 0 })
          ? `Pendapatan: Rp ${numberText(latest.revenue, { digits: 0 })}`
          : null,
        numberText(latest.netIncome, { digits: 0 })
          ? `Laba bersih: Rp ${numberText(latest.netIncome, { digits: 0 })}`
          : null,
        numberText(latest.netMarginPct, { digits: 2 })
          ? `Margin bersih: ${numberText(latest.netMarginPct, {
              digits: 2,
              suffix: "%",
            })}`
          : null,
        numberText(financials.yoyGrowth?.netIncomePct, { digits: 2 })
          ? `Pertumbuhan laba YoY: ${numberText(
              financials.yoyGrowth.netIncomePct,
              { digits: 2, suffix: "%" }
            )}`
          : null,
        numberText(latest.debtToEquity, { digits: 2 })
          ? `DER: ${numberText(latest.debtToEquity, {
              digits: 2,
              suffix: "x",
            })}`
          : null,
        numberText(latest.cashFlowOperating, { digits: 0 })
          ? `Arus kas operasi: Rp ${numberText(latest.cashFlowOperating, {
              digits: 0,
            })}`
          : null,
        numberText(latest.freeCashFlow, { digits: 0 })
          ? `Free cash flow: Rp ${numberText(latest.freeCashFlow, {
              digits: 0,
            })}`
          : null,
      ]
        .filter(Boolean)
        .join("; "),
      evidenceId(report, "financials", "ev_mixed_financials")
    );
  }

  const flow = report.flowLens?.foreignFlow;
  if (flow) {
    add(
      "Fakta flow",
      [
        flow.cumulative5d ? `Net asing 5H: ${flow.cumulative5d}` : null,
        flow.recentTrend ? `Tren: ${flow.recentTrend}` : null,
      ]
        .filter(Boolean)
        .join("; "),
      evidenceId(report, "flowlens", "ev_mixed_flow")
    );
  }

  const peers = report.peerLens?.peers ?? [];
  if (peers.length > 0) {
    add(
      "Peer comparison",
      peers
        .slice(0, 3)
        .map(
          (peer) =>
            `Peer ${peer.symbol}: PER ${
              numberText(peer.pe, { digits: 1, suffix: "x" }) ?? "-"
            }, PBV ${numberText(peer.pb, { digits: 2, suffix: "x" }) ?? "-"}`
        )
        .join("; "),
      evidenceId(report, "peers", "ev_mixed_peers")
    );
  }

  const actions = report.events?.actions ?? [];
  if (actions.length > 0) {
    add(
      "Aksi korporasi",
      actions
        .slice(0, 3)
        .map(
          (action) =>
            `${action.action_type ?? "Aksi"}: ${
              action.description ?? "-"
            }${action.date ? ` (${action.date})` : ""}`
        )
        .join("; "),
      evidenceId(report, "events", "ev_mixed_events")
    );
  }

  for (const document of (report.documents ?? []).slice(0, 3)) {
    add(
      `Dokumen: ${document.title} (${document.section})`,
      document.text.slice(0, 700),
      document.evidenceId
    );
  }

  return sources;
}

function theorySources(hits: TheorySearchHit[]): string {
  return hits
    .slice(0, 3)
    .map(
      (hit) =>
        `[${hit.chunk.evidenceId}] ${hit.chunk.title} — ${hit.chunk.section}\n` +
        `${hit.chunk.text.slice(0, 1200)}\nSumber: ${hit.chunk.source}`
    )
    .join("\n\n");
}

function ungroundedPercentages(
  answer: string,
  facts: string
): string[] {
  const values = (text: string) =>
    [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((match) =>
      Number(match[1].replace(",", "."))
    );
  const factValues = values(facts);
  return [...answer.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)]
    .map((match) => ({
      raw: match[0].trim(),
      value: Number(match[1].replace(",", ".")),
    }))
    .filter(
      (item) =>
        !factValues.some(
          (value) => Math.abs(value - item.value) <= Math.max(0.01, value * 0.02)
        )
    )
    .map((item) => item.raw);
}

function fallbackAnswer(
  report: CompanyIntelligenceReport,
  factSources: MixedFactSource[],
  theoryHits: TheorySearchHit[],
  reason: "empty" | "validation_failed" | "generate_error",
  diagnostics?: MixedAnswerDiagnostics
): MixedAnswer {
  const facts = factSources.slice(0, 3);
  const theory = theoryHits.slice(0, 2);
  const factText = facts
    .map((source) => `**${source.label}**: ${source.text} [${source.id}]`)
    .join("\n\n");
  const theoryText = theory
    .map(
      (hit) =>
        `**${hit.chunk.title} — ${hit.chunk.section}**: ` +
        `${hit.chunk.text.slice(0, 500)} [${hit.chunk.evidenceId}]`
    )
    .join("\n\n");
  return {
    answer: [
      `**Fakta ${report.symbol}**`,
      factText || "Fakta emiten belum tersedia.",
      theoryText ? `\n**Konsep teori**\n${theoryText}` : "",
      reason === "empty"
        ? "\nMateri teori yang relevan belum tersedia; jawaban dibatasi pada fakta emiten."
        : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    citations: [
      ...facts.map((source) => source.id),
      ...theory.map((hit) => hit.chunk.evidenceId),
    ],
    theoryCitations: theory.map((hit) => hit.chunk.evidenceId),
    factCitations: facts.map((source) => source.id),
    usedFallback: true,
    fallbackReason: reason,
    diagnostics,
  };
}

function usedCitations(answer: string): string[] {
  return [
    ...new Set(
      [...answer.matchAll(/\[([^\]]+)\]/g)]
        .map((match) => match[1].trim())
        .filter(Boolean)
    ),
  ];
}

export async function answerMixedQuestion(
  options: MixedAnswerOptions
): Promise<MixedAnswer> {
  const { question, report, theoryHits } = options;
  const factSources = buildMixedFactSources(report);
  if (theoryHits.length === 0) {
    return fallbackAnswer(report, factSources, [], "empty");
  }
  if (factSources.length === 0) {
    return fallbackAnswer(report, [], theoryHits, "empty");
  }

  const factText = factSources
    .map((source) => `[${source.id}] ${source.label}: ${source.text}`)
    .join("\n\n");
  const theoryIds = new Set(theoryHits.map((hit) => hit.chunk.evidenceId));
  const factIds = new Set(factSources.map((source) => source.id));
  const allowedIds = [...theoryIds, ...factIds].join(", ");
  const userPrompt = [
    `Pertanyaan: ${question}`,
    "",
    `Fakta emiten ${report.symbol} (${report.companyName}):`,
    factText,
    "",
    "Sumber teori:",
    theorySources(theoryHits),
    "",
    `ID yang boleh dikutip: ${allowedIds}`,
    "Jawab dengan memisahkan fakta emiten dan konsep teori. Sitasi setiap angka dan klaim.",
  ].join("\n");

  const generate =
    options.generate ??
    ((input: { systemPrompt: string; userPrompt: string }) =>
      callOpenRouter<string>({
        systemPrompt: input.systemPrompt,
        userPrompt: input.userPrompt,
        responseFormat: "text",
        temperature: 0.2,
      }));

  try {
    const generated = (await generate({ systemPrompt: SYSTEM_PROMPT, userPrompt })).trim();
    if (!generated) {
      return fallbackAnswer(report, factSources, theoryHits, "empty");
    }

    const used = usedCitations(generated);
    const unknown = used.filter(
      (id) => !theoryIds.has(id) && !factIds.has(id)
    );
    const citedTheory = used.filter((id) => theoryIds.has(id));
    const citedFacts = used.filter((id) => factIds.has(id));
    // Evidence ids are alphanumeric and must not be parsed as financial
    // numbers (e.g. theory_de8e7446457a).
    const answerText = generated.replace(/\[[^\]]+\]/g, " ");
    const hasNumbers = extractNumericTokens(answerText).length > 0;
    const factGroundingText = factSources
      .map((source) => source.text)
      .join("\n");
    const grounding = numericGrounding(answerText, factGroundingText);
    const ungroundedPercent = ungroundedPercentages(
      answerText,
      factGroundingText
    );
    const advice = hasAdviceLanguage(generated);

    if (
      unknown.length > 0 ||
      citedTheory.length === 0 ||
      citedFacts.length === 0 ||
      grounding.ungrounded.length > 0 ||
      ungroundedPercent.length > 0 ||
      advice
    ) {
      return fallbackAnswer(
        report,
        factSources,
        theoryHits,
        "validation_failed",
        {
          unknownCitations: unknown,
          citedTheory,
          citedFacts,
          ungroundedNumbers: [
            ...grounding.ungrounded,
            ...ungroundedPercent,
          ],
          advice,
          hasNumbers,
        }
      );
    }

    return {
      answer: generated,
      citations: used,
      theoryCitations: citedTheory,
      factCitations: citedFacts,
      usedFallback: false,
    };
  } catch {
    return fallbackAnswer(report, factSources, theoryHits, "generate_error");
  }
}
