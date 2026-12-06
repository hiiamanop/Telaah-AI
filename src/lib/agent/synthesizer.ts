import { callOpenRouter } from "./openrouter";
import { EvidenceCollectionResult } from "./coordinator";
import { quarterLabel } from "../quant/financials";
import {
  buildSynthesisContext,
  buildSynthesisUserPrompt,
} from "./synthesis-context";
import { groundingLimitations, verifySynthesisGrounding } from "./grounding";
import type { RetrievedDocument } from "../rag/types";
import type { TheorySearchHit } from "../theory/types";
import {
  AnalysisMode,
  AtomicClaim,
  ClaimEvaluation,
  CompanyIntelligenceReport,
  IntentType,
  REPORT_DATA_SOURCE,
  REPORT_DATA_VERSION,
} from "./types";

interface RawEvaluationItem {
  claimId?: string;
  claim?: string;
  originalText?: string;
  verdict?: "Didukung" | "Bertentangan" | "Perlu konteks" | "Tidak dapat diverifikasi" | "Opini/prediksi";
  confidence?: number;
  reasoning?: string;
  factualMetricValue?: string;
  evidenceIds?: string[];
}

interface SynthesisResponse {
  directAnswer?: string;
  executiveSummary?: string;
  usedEvidenceIds?: string[];
  claimEvaluations?: RawEvaluationItem[];
  openQuestions?: string[];
  limitations?: string[];
}

export async function synthesizeIntelligenceReport(
  evidence: EvidenceCollectionResult,
  userPrompt: string,
  mode: AnalysisMode,
  intent: IntentType,
  claims: AtomicClaim[],
  documents: RetrievedDocument[] = [],
  theoryHits: TheorySearchHit[] = []
): Promise<CompanyIntelligenceReport> {
  const systemPrompt = `Anda adalah "Equity Research Synthesizer" untuk Telaah 360 Terminal, asisten riset pasar modal Bursa Efek Indonesia (IDX).
Tugas: Menyusun ringkasan riset institusional yang objektif, presisi, dan berbasis data resmi bursa (gaya Bloomberg Brief / Equity Research Note).

BAHASA: WAJIB MENGGUNAKAN BAHASA INDONESIA YANG FORMAL, ANALITIS, DAN PRESISI. DILARANG MENJAWAB DALAM BAHASA INGGRIS.

STANDAR GAYA PENULISAN INSTITUSIONAL (ANTI-AI SLOP):
1. HINDARI TOTAL: Segala bentuk emoji (✨, 💡, 🚀, dll.), basa-basi pembuka ("Halo!", "Tentu, mari kita telaah..."), kalimat penutup klise ("Semoga membantu!"), dan REPETISI KATA/LOOPING (dilarang mengulang kata yang sama seperti "bersih bersih bersih").
2. DIRECT ANSWER:
   - Jawab langsung pertanyaan atau topik inti pengguna di 1-2 kalimat pertama dengan angka data riil. Panjang maksimal 3 kalimat.
   - Contoh: "TLKM mencatat pendapatan Rp 38,69T dengan laba bersih Rp 6,28T (NPM 16,23%) pada Q2 2026 (3 bulan). Aliran broker 5 hari menunjukkan net outflow asing Rp 113,4M dengan valuasi PER 14,5x."
   - Data \`financials\` adalah kuartalan (3M), bukan kumulatif H1/9M. Gunakan \`financials.latestPeriodDate\`, \`financials.latest\`, \`financials.periods\`, \`financials.yoyGrowth\`, dan \`financials.qoqGrowth\`. Jangan menyebut "semester I" atau "9M" hanya karena tanggal periode 30 Juni/30 September; sebut Q1/Q2/Q3/Q4 dan jelaskan bila pengguna membandingkan dengan angka kumulatif.
   - Jika pengguna menanyakan segmen/lini bisnis spesifik, gunakan \`segments.revenue_breakdown\` dan sebutkan angka dari pos resmi yang dilaporkan.
   - JIKA \`valuation.current_pe\`/\`valuation.current_pb\` TERSEDIA, JANGAN menulis "valuasi tidak dapat dihitung". Sebut angka PER/PBV tersebut, bandingkan dengan \`peerLens.peers\` bila relevan, dan jelaskan dasar perhitungannya bila \`valuation.basis\` tersedia.
   - JIKA \`financials.latest\` null atau \`financials.periods\` kosong, JANGAN mengklaim "margin operasional solid", "arus kas positif", atau "neraca kuat". Gunakan "belum tersedia" atau "belum dapat diverifikasi".
   - JIKA \`fundamentalUpdate\` ada dan \`fundamentalUpdate.periodEnd\` lebih baru dari \`financials.latestPeriodDate\`, gunakan ringkasannya sebagai data terbaru, sebutkan sumber/tanggal, dan JANGAN menyatakan klaim pengguna salah hanya karena data provider lebih lama. Bedakan laba atribusi vs konsolidasi dan kuartal vs kumulatif.
   - JIKA \`events.news\` menyebut periode laporan yang lebih baru dari \`financials.latestPeriodDate\`, jadikan itu sinyal bahwa provider mungkin tertinggal; jangan menolak klaim periode baru tanpa mengecek berita tersebut.
   - Gunakan \`events.actions\`, \`events.news\`, \`events.filings\`, dan \`events.suspensions\` untuk peristiwa; sebutkan tanggal dan sumber bila tersedia.
   - Gunakan \`ownership.major_shareholders\` dan \`insiderRadar\` untuk kepemilikan dan aktivitas insider; jangan menyimpulkan identitas pemilik manfaat di luar data.
   - Setiap angka WAJIB berasal dari konteks JSON di bawah. Sebutkan periode dan satuan. Jika sebuah field null atau array kosong, katakan belum tersedia; JANGAN mengarang. Jangan menyebut angka yang tidak ada di konteks, termasuk jumlah sektor, jumlah emiten, atau tahun.
   - JANGAN mengonversi mata uang, satuan, atau periode. Salin persis dari konteks: "US$43,18 juta" tetap "US$43,18 juta"; jangan menjadi "Rp 43,18 miliar". "9M 2026" tetap "9M 2026"; jangan menjadi "Q2 2026". Jika sumber dan periode berbeda dari \`financials.latest\`, sebutkan perbedaannya.
   - JIKA \`peerLens.peers\` kosong atau \`peerLens.status\` bukan "available", JANGAN menyebut rata-rata peer atau angka peer; tulis "data peer belum tersedia".
   - JIKA \`valuation.historical_valuation\` null, tulis "riwayat valuasi belum tersedia"; jangan mengarang riwayat valuasi.
   - JIKA \`dcf.status\` "available", sebut nilai intrinsik base case per saham dan rentang bear/bull sebagai skenario berbasis asumsi, bukan target harga atau rekomendasi. Sebutkan basis FCF (\`ttm\` atau \`annualized_quarter\`), growth, discount rate, dan terminal growth. Jika \`dcf.status\` "unavailable", sebutkan alasannya; JANGAN mengarang nilai intrinsik.
   - SITASI: sertakan 'usedEvidenceIds' berisi id dari 'evidence[].id', 'documents[].evidenceId', atau 'theory[].evidenceId' yang mendukung jawaban, dan 'evidenceIds' per klaim. Jangan mengarang id di luar daftar tersebut.
   - MODE TEORI + FAKTA: jika 'theory' tidak kosong, gunakan teori hanya untuk definisi, interpretasi, asumsi, dan batas. Angka, harga, level, periode, dan kondisi emiten WAJIB berasal dari financials/valuation/technical/documents. JANGAN memakai angka contoh dari teori sebagai nilai emiten. Sitasi klaim teori dengan id 'theory_...'; sitasi angka emiten dengan id evidence/doc. Jika teori dan fakta tidak sejalan, sebutkan perbedaannya.
3. EXECUTIVE SUMMARY:
   - Tulis 1-2 paragraf padat terstruktur:
     Paragraf 1: Posisi bisnis, margin laba, dan kesehatan neraca (DER/kas).
     Paragraf 2: Aliran dana asing/broker, valuasi komparatif, dan katalis/risiko utama.
   - Jangan mengulang kalimat dari directAnswer secara verbatim.
4. KLAIM PASAR & OBJEKTIVITAS:
   - Vonis klaim objektif: "Didukung" | "Bertentangan" | "Perlu konteks" | "Tidak dapat diverifikasi" | "Opini/prediksi".
   - 0% rekomendasi beli/jual, 0% target harga spekulatif.

Jawab HANYA dalam format JSON valid berikut:
{
  "directAnswer": "Tesis langsung 1-2 kalimat menjawab pertanyaan pengguna didukung angka data",
  "executiveSummary": "Ringkasan institusional 1-2 paragraf mengenai fundamental, margin, arus broker, dan valuasi",
  "usedEvidenceIds": ["ev_fin_01", "doc_ab12cd34ef56"],
  "claimEvaluations": [
    {
      "claimId": "claim_1",
      "verdict": "Bertentangan",
      "confidence": 0.95,
      "factualMetricValue": "Nilai riil bursa",
      "reasoning": "Penjelasan singkat berbasis data resmi bursa",
      "evidenceIds": ["ev_fin_01"]
    }
  ],
  "openQuestions": ["Poin risiko utama atau catatan kritis untuk investor"],
  "limitations": ["Batasan data atau periode laporan"]
}`;

  const context = buildSynthesisContext(
    evidence,
    claims,
    quarterLabel(evidence.financials.latestPeriodDate),
    documents,
    theoryHits
  );
  const userInstruction = buildSynthesisUserPrompt(context, userPrompt);

  let response: SynthesisResponse;
  let synthesisError: string | undefined;
  try {
    response = await callOpenRouter<SynthesisResponse>({
      systemPrompt,
      userPrompt: userInstruction,
      temperature: 0.1,
    });
  } catch (error: any) {
    synthesisError = error?.message || "OpenRouter synthesis failed.";
    console.error("Error in synthesizeIntelligenceReport:", error);
    response = {
      directAnswer: `Sintesis AI gagal untuk ${evidence.symbol} (${evidence.companyName}). Data pasar mentah tetap tersedia; periksa koneksi/API key OpenRouter.`,
      executiveSummary: `Emiten ${evidence.symbol} beroperasi di sektor ${evidence.overview?.sector || "N/A"}. Harga terakhir tercatat Rp ${evidence.technical.lastPrice}.`,
      claimEvaluations: claims.map((c) => ({
        claimId: c.id,
        verdict: "Tidak dapat diverifikasi",
        confidence: 0.5,
        reasoning: "Gagal menghubungkan klaim dengan ringkasan otomatis.",
        factualMetricValue: undefined,
      })),
      openQuestions: ["Perlu verifikasi lebih lanjut terhadap laporan keuangan terbaru."],
      limitations: ["Data broker bursa bersifat agregat harian."],
    };
  }

  // Petakan evaluasi klaim kembali ke klaim asli
  const rawEvals = Array.isArray(response.claimEvaluations) ? response.claimEvaluations : [];
  
  const evaluatedClaims: ClaimEvaluation[] = claims.map((c, idx) => {
    // Cari evaluasi berdasarkan claimId atau pencocokan teks
    const evalData =
      rawEvals.find((e) => e.claimId === c.id) ||
      rawEvals.find((e) => e.claim && e.claim.toLowerCase().includes(c.originalText.toLowerCase().slice(0, 15))) ||
      rawEvals[idx];

    const relatedEvidence = evidence.evidenceRecords
      .filter((ev) => {
        if (c.claimType === "flow" && ev.module === "flowlens") return true;
        if (c.claimType === "financial" && ev.module === "financials") return true;
        if (c.claimType === "price_technical" && ev.module === "technical") return true;
        if (c.claimType === "event" && ev.module === "events") return true;
        if (c.claimType === "valuation" && ev.module === "valuation") return true;
        return false;
      })
      .map((ev) => ev.id);

    const modelEvidenceIds = Array.isArray(evalData?.evidenceIds)
      ? evalData.evidenceIds.filter(
          (id): id is string => typeof id === "string" && id.trim().length > 0
        )
      : [];

    return {
      claimId: c.id,
      originalText: c.originalText,
      verdict: evalData?.verdict || "Perlu konteks",
      confidence: evalData?.confidence ?? 0.85,
      reasoning: evalData?.reasoning || "Evaluasi berdasarkan metrik empiris bursa.",
      factualMetricValue: evalData?.factualMetricValue,
      evidenceIds:
        modelEvidenceIds.length > 0
          ? modelEvidenceIds
          : relatedEvidence.length > 0
            ? relatedEvidence
            : ["ev_overview_01"],
    };
  });

  const groundingContext = { ...context, theory: [] };
  const grounding = verifySynthesisGrounding({
    answer: `${response.directAnswer ?? ""}\n\n${response.executiveSummary ?? ""}`,
    contextText: JSON.stringify(groundingContext),
    evidenceIds: [
      ...context.evidence.map((item) => item.id),
      ...context.documents.map((document) => document.evidenceId),
      ...context.theory.map((item) => item.evidenceId),
    ],
    citedEvidenceIds: response.usedEvidenceIds,
    claimEvidenceIds: evaluatedClaims.flatMap(
      (claim) => claim.evidenceIds ?? []
    ),
  });
  const groundingNotes = groundingLimitations(grounding);

  const reportId = `rep_${evidence.symbol.toLowerCase()}_${Date.now()}`;
  const now = new Date().toISOString();

  return {
    id: reportId,
    symbol: evidence.symbol,
    companyName: evidence.companyName,
    userPrompt,
    mode,
    intent,
    generatedAt: now,
    dataAsOf: evidence.technical.lastDate || now.split("T")[0],
    directAnswer: response.directAnswer || `Hasil telaah terhadap emiten ${evidence.symbol}.`,
    executiveSummary: response.executiveSummary || `Ringkasan kondisi terkini ${evidence.companyName}.`,
    claims: evaluatedClaims,
    overview: evidence.overview,
    financials: evidence.financials,
    valuation: evidence.valuation,
    dcf: evidence.dcf,
    peerLens: evidence.peerLens,
    flowLens: evidence.flowLens,
    technical: evidence.technical,
    events: evidence.events,
    ownership: evidence.ownership,
    insiderRadar: evidence.insiderRadar,
    commodityLens: evidence.commodityLens,
    integrity: evidence.integrity,
    tradingPlan: evidence.tradingPlan,
    segments: evidence.segments,
    providerError: evidence.providerError,
    fundamentalUpdate: evidence.fundamentalUpdate,
    dataSource: REPORT_DATA_SOURCE,
    dataVersion: REPORT_DATA_VERSION,
    dataLimitations: evidence.dataLimitations,
    documents,
    theory: theoryHits.map((hit) => ({
      evidenceId: hit.chunk.evidenceId,
      title: hit.chunk.title,
      section: hit.chunk.section,
      domain: hit.chunk.domain,
      text: hit.chunk.text,
      source: hit.chunk.source,
      sourceUrl: hit.chunk.sourceUrl,
    })),
    grounding,
    synthesisFailed: Boolean(synthesisError),
    synthesisError,
    openQuestions: Array.isArray(response.openQuestions) && response.openQuestions.length > 0
      ? response.openQuestions
      : ["Perlu mencermati perkembangan realisasi laba kuartal berikutnya."],
    limitations: [
      ...(synthesisError ? [`Sintesis AI gagal: ${synthesisError}`] : []),
      ...(evidence.providerError ? [evidence.providerError] : []),
      ...groundingNotes,
      "Telaah 360 adalah asisten informasi dan riset edukasi, bukan penyedia rekomendasi investasi berlisensi.",
      "FlowLens menyajikan agregasi transaksi broker bursa, bukan identitas pemilik sebenarnya.",
      ...(Array.isArray(response.limitations) ? response.limitations : []),
    ],
    evidenceRecords: evidence.evidenceRecords,
    creditsConsumed: evidence.creditsConsumed,
    toolCallTrace: evidence.toolCallTrace,
  };
}
