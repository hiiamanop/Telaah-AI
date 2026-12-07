import { NextRequest, NextResponse } from "next/server";
import { getMarketProvider } from "@/lib/market";
import {
  RATE_LIMIT_RULES,
  guardRateLimit,
} from "@/lib/security/rate-limit";
import { computeTechnicalIndicators } from "@/lib/quant/indicators";
import { extractValuationMultiples } from "@/lib/sectors/types";
import {
  bodyTooLarge,
  compareRequestSchema,
  validationMessage,
} from "@/lib/security/api-schemas";

export interface StockCompareMetric {
  category: string;
  name: string;
  valueA: string | number;
  valueB: string | number;
  winner?: "A" | "B" | "TIE";
  explanation: string;
}

export interface StockCompareResult {
  symbolA: string;
  nameA: string;
  priceA: number;
  sectorA: string;
  symbolB: string;
  nameB: string;
  priceB: number;
  sectorB: string;
  metrics: StockCompareMetric[];
  verdictA: string;
  verdictB: string;
  retailSummary: string;
}

export async function POST(req: NextRequest) {
  const limited = await guardRateLimit(req, "compare", RATE_LIMIT_RULES.compare);
  if (limited) return limited;

  try {
    if (bodyTooLarge(req)) {
      return NextResponse.json({ error: "Request terlalu besar." }, { status: 413 });
    }
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: "Body JSON tidak valid." }, { status: 400 });
    }
    const parsed = compareRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: validationMessage(parsed.error) },
        { status: 400 }
      );
    }
    const body = parsed.data;
    let symbolA = body.symbolA?.trim()?.toUpperCase()?.replace(".JK", "");
    let symbolB = body.symbolB?.trim()?.toUpperCase()?.replace(".JK", "");

    if (!symbolA || !symbolB) {
      // Check if user sent a prompt like "Bandingkan BBCA vs BBRI"
      const prompt = body.prompt || "";
      const matches = prompt.match(/\b([A-Z]{4})\b.*?(?:vs|dan|dengan|lawan|bandingkan)\b.*?([A-Z]{4})\b/i);
      if (matches) {
        symbolA = matches[1].toUpperCase();
        symbolB = matches[2].toUpperCase();
      }
    }

    if (!symbolA || !symbolB || !/^[A-Z]{4}$/.test(symbolA) || !/^[A-Z]{4}$/.test(symbolB)) {
      return NextResponse.json(
        { error: "Mohon sertakan 2 kode saham IDX 4 huruf yang valid (contoh: BBCA dan BBRI)." },
        { status: 400 }
      );
    }

    const client = getMarketProvider();
    const ninetyDaysAgo = new Date(Date.now() - 95 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];

    // Fetch data in parallel for both tickers
    const [reportA, reportB, dailyA, dailyB, flowA, flowB] = await Promise.allSettled([
      client.getCompanyReport(symbolA, ["overview", "valuation", "financials", "peers"]),
      client.getCompanyReport(symbolB, ["overview", "valuation", "financials", "peers"]),
      client.getDailyTransactions(symbolA, ninetyDaysAgo),
      client.getDailyTransactions(symbolB, ninetyDaysAgo),
      client.getForeignFlow(symbolA),
      client.getForeignFlow(symbolB),
    ]);

    const repA = reportA.status === "fulfilled" ? reportA.value : null;
    const repB = reportB.status === "fulfilled" ? reportB.value : null;
    const txA = dailyA.status === "fulfilled" ? (dailyA.value || []) : [];
    const txB = dailyB.status === "fulfilled" ? (dailyB.value || []) : [];
    const fA = flowA.status === "fulfilled" ? flowA.value : [];
    const fB = flowB.status === "fulfilled" ? flowB.value : [];

    const techA = computeTechnicalIndicators(txA);
    const techB = computeTechnicalIndicators(txB);

    const multA = extractValuationMultiples(repA?.valuation);
    const multB = extractValuationMultiples(repB?.valuation);

    // Extract metrics
    const priceA = techA.lastPrice || multA.lastClosePrice || 0;
    const priceB = techB.lastPrice || multB.lastClosePrice || 0;

    const peA = multA.pe;
    const peB = multB.pe;

    const pbA = multA.pb;
    const pbB = multB.pb;

    // Foreign net flow (sum last 5 days)
    const flowItemsA = Array.isArray(fA) ? fA : Array.isArray((fA as any)?.data) ? (fA as any).data : [];
    const flowItemsB = Array.isArray(fB) ? fB : Array.isArray((fB as any)?.data) ? (fB as any).data : [];

    const hasFlowA = flowItemsA.length > 0;
    const hasFlowB = flowItemsB.length > 0;
    const netFlowA = flowItemsA.slice(0, 5).reduce((acc: number, cur: any) => acc + (cur.net_foreign_inflow || cur.net_foreign_flow || 0), 0);
    const netFlowB = flowItemsB.slice(0, 5).reduce((acc: number, cur: any) => acc + (cur.net_foreign_inflow || cur.net_foreign_flow || 0), 0);

    const metrics: StockCompareMetric[] = [
      {
        category: "Valuasi",
        name: "Price to Earnings (PER)",
        valueA: peA ? `${peA.toFixed(1)}x` : "N/A",
        valueB: peB ? `${peB.toFixed(1)}x` : "N/A",
        winner: peA && peB ? (peA < peB ? "A" : peB < peA ? "B" : "TIE") : undefined,
        explanation: "PER lebih rendah menunjukkan valuasi harga saham relatif lebih murah terhadap laba per saham.",
      },
      {
        category: "Valuasi",
        name: "Price to Book (PBV)",
        valueA: pbA ? `${pbA.toFixed(2)}x` : "N/A",
        valueB: pbB ? `${pbB.toFixed(2)}x` : "N/A",
        winner: pbA && pbB ? (pbA < pbB ? "A" : pbB < pbA ? "B" : "TIE") : undefined,
        explanation: "PBV mencerminkan kelipatan harga pasar dibanding nilai aset bersih (buku) perusahaan.",
      },
      {
        category: "Arus Modal",
        name: "Foreign Flow (5 Hari)",
        valueA: !hasFlowA
          ? "N/A"
          : netFlowA >= 0
            ? `+Rp ${(netFlowA / 1e9).toFixed(1)} M`
            : `-Rp ${(Math.abs(netFlowA) / 1e9).toFixed(1)} M`,
        valueB: !hasFlowB
          ? "N/A"
          : netFlowB >= 0
            ? `+Rp ${(netFlowB / 1e9).toFixed(1)} M`
            : `-Rp ${(Math.abs(netFlowB) / 1e9).toFixed(1)} M`,
        winner: hasFlowA && hasFlowB ? (netFlowA > netFlowB ? "A" : netFlowB > netFlowA ? "B" : "TIE") : undefined,
        explanation: "Akumulasi dana asing yang positif menunjukkan minat institusi luar negeri terhadap emiten.",
      },
      {
        category: "Teknikal",
        name: "Tren Jangka Pendek",
        valueA: techA.trendAssessment,
        valueB: techB.trendAssessment,
        winner: techA.trendAssessment === "Bullish" ? "A" : techB.trendAssessment === "Bullish" ? "B" : "TIE",
        explanation: "Status tren teknikal berdasarkan pergerakan harga relatif terhadap rata-rata MA20 & MA50.",
      },
    ];

    const result: StockCompareResult = {
      symbolA,
      nameA: repA?.company_name || repA?.overview?.company_name || symbolA,
      priceA,
      sectorA: repA?.overview?.sector || "IDX",
      symbolB,
      nameB: repB?.company_name || repB?.overview?.company_name || symbolB,
      priceB,
      sectorB: repB?.overview?.sector || "IDX",
      metrics,
      verdictA: !hasFlowA
        ? "Data arus asing tidak tersedia"
        : netFlowA > 0
          ? "Akumulasi Asing Positif"
          : "Tekanan Jual Asing",
      verdictB: !hasFlowB
        ? "Data arus asing tidak tersedia"
        : netFlowB > 0
          ? "Akumulasi Asing Positif"
          : "Tekanan Jual Asing",
      retailSummary: `Komparasi langsung antara **${symbolA}** dan **${symbolB}**: ` +
        (peA && peB
          ? peA < peB
            ? `${symbolA} memiliki valuasi PER lebih atraktif (${peA.toFixed(1)}x vs ${peB.toFixed(1)}x). `
            : `${symbolB} memiliki valuasi PER lebih atraktif (${peB.toFixed(1)}x vs ${peA.toFixed(1)}x). `
          : "") +
        (hasFlowA && hasFlowB
          ? netFlowA > netFlowB
            ? `Aliran dana asing dalam 5 hari terakhir lebih dominan masuk ke **${symbolA}**.`
            : `Aliran dana asing dalam 5 hari terakhir lebih dominan masuk ke **${symbolB}** serta mencatatkan akumulasi lebih kuat.`
          : "Data arus asing tidak tersedia untuk perbandingan flow."),
    };

    return NextResponse.json({ success: true, comparison: result });
  } catch (error: any) {
    console.error("Error in /api/compare:", error);
    return NextResponse.json(
      { error: error.message || "Gagal melakukan perbandingan saham." },
      { status: 500 }
    );
  }
}
