import type { CompanyOverview, ValuationData } from "@/lib/sectors/types";
import type { FinancialHealthAnalysis } from "./financials";

export type DcfScenarioName = "bear" | "base" | "bull";

export interface DcfScenario {
  name: DcfScenarioName;
  growthRate: number;
  discountRate: number;
  terminalGrowth: number;
  enterpriseValue: number;
  equityValue: number;
  intrinsicValuePerShare: number;
  upsidePct: number | null;
}

export interface DcfResult {
  status: "available" | "unavailable";
  method: "FCFF_DCF";
  reason?: string;
  symbol: string;
  currency: string;
  asOfDate: string | null;
  dataQuality: "high" | "medium" | "low";
  assumptions?: {
    baseFreeCashFlow: number;
    fcfBasis: "ttm" | "annualized_quarter";
    sharesOutstanding: number;
    netDebt: number;
    currentPrice: number | null;
    revenueGrowthPct: number;
    discountRate: number;
    terminalGrowth: number;
    years: number;
  };
  scenarios?: Record<DcfScenarioName, DcfScenario>;
  sensitivity?: Array<{
    discountRate: number;
    terminalGrowth: number;
    intrinsicValuePerShare: number;
  }>;
  warnings: string[];
}

export interface DcfInput {
  symbol: string;
  sector?: string | null;
  industry?: string | null;
  companyName?: string | null;
  freeCashFlow: number | null;
  fcfBasis: "ttm" | "annualized_quarter";
  sharesOutstanding: number | null;
  netDebt: number | null;
  currentPrice: number | null;
  revenueGrowthPct?: number | null;
  currency?: string;
  asOfDate?: string | null;
}

const DEFAULT_DISCOUNT_RATE = 0.11;
const DEFAULT_TERMINAL_GROWTH = 0.03;
const DEFAULT_GROWTH = 0.05;
const FORECAST_YEARS = 5;
const MIN_SPREAD = 0.01;
const MIN_GROWTH = -0.05;
const MAX_GROWTH = 0.25;

function unavailable(
  symbol: string,
  reason: string,
  warnings: string[] = []
): DcfResult {
  return {
    status: "unavailable",
    method: "FCFF_DCF",
    reason,
    symbol,
    currency: "IDR",
    asOfDate: null,
    dataQuality: "low",
    warnings,
  };
}

function finite(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function scenario(
  freeCashFlow: number,
  shares: number,
  netDebt: number,
  currentPrice: number | null,
  name: DcfScenarioName,
  growthRate: number,
  discountRate: number,
  terminalGrowth: number
): DcfScenario {
  let presentValue = 0;
  let projected = freeCashFlow;
  for (let year = 1; year <= FORECAST_YEARS; year += 1) {
    projected *= 1 + growthRate;
    presentValue += projected / (1 + discountRate) ** year;
  }
  const terminalValue =
    (projected * (1 + terminalGrowth)) /
    Math.max(MIN_SPREAD, discountRate - terminalGrowth);
  const enterpriseValue =
    presentValue + terminalValue / (1 + discountRate) ** FORECAST_YEARS;
  const equityValue = enterpriseValue - netDebt;
  const intrinsicValuePerShare = equityValue / shares;
  return {
    name,
    growthRate,
    discountRate,
    terminalGrowth,
    enterpriseValue,
    equityValue,
    intrinsicValuePerShare,
    upsidePct:
      currentPrice && currentPrice > 0
        ? (intrinsicValuePerShare / currentPrice - 1) * 100
        : null,
  };
}

/**
 * Deterministic five-year FCFF DCF. It never invents a fair value: absent FCF,
 * shares, or net debt returns an unavailable result. Banks and other financial
 * issuers are rejected because FCFF is not meaningful for a balance-sheet model.
 */
export function calculateDcf(input: DcfInput): DcfResult {
  const warnings: string[] = [];
  const issuerLabel = `${input.sector ?? ""} ${input.industry ?? ""} ${
    input.companyName ?? ""
  }`.toLowerCase();
  if (
    /\bbank\b|perbankan|financial services|financials|finance|financing|asuransi|insurance|sekuritas|securities/.test(
      issuerLabel
    )
  ) {
    return unavailable(
      input.symbol,
      "DCF tidak cocok untuk bank/jasa keuangan; gunakan PBV/ROE dan kualitas neraca.",
      ["Model FCFF tidak diterapkan pada bank atau perusahaan jasa keuangan."]
    );
  }
  const freeCashFlow = finite(input.freeCashFlow);
  const shares = finite(input.sharesOutstanding);
  const netDebt = finite(input.netDebt);
  if (freeCashFlow === null)
    return unavailable(input.symbol, "Free cash flow tidak tersedia.");
  if (freeCashFlow <= 0)
    return unavailable(input.symbol, "Free cash flow negatif atau nol.");
  if (shares === null || shares <= 0)
    return unavailable(input.symbol, "Jumlah saham beredar tidak tersedia.");
  if (netDebt === null)
    return unavailable(input.symbol, "Net debt tidak tersedia.");

  const rawGrowth = finite(input.revenueGrowthPct);
  const growthRate = clamp(
    (rawGrowth ?? DEFAULT_GROWTH * 100) / 100,
    MIN_GROWTH,
    MAX_GROWTH
  );
  if (rawGrowth === null) {
    warnings.push(
      "Pertumbuhan pendapatan tidak tersedia; memakai asumsi 5% (base)."
    );
  } else if (Math.abs(growthRate - rawGrowth / 100) > 1e-9) {
    warnings.push("Pertumbuhan pendapatan dibatasi ke rentang -5% sampai 25%.");
  }
  const currentPrice = finite(input.currentPrice);
  if (currentPrice === null || currentPrice <= 0) {
    warnings.push("Harga pasar tidak tersedia; upside tidak dihitung.");
  }
  if (input.fcfBasis === "annualized_quarter") {
    warnings.push(
      "FCF satu kuartal disetahunkan (×4); ini estimasi kasar, bukan TTM."
    );
  }

  const discountRate = DEFAULT_DISCOUNT_RATE;
  const terminalGrowth = DEFAULT_TERMINAL_GROWTH;
  const base = scenario(
    freeCashFlow,
    shares,
    netDebt,
    currentPrice,
    "base",
    growthRate,
    discountRate,
    terminalGrowth
  );
  const bear = scenario(
    freeCashFlow,
    shares,
    netDebt,
    currentPrice,
    "bear",
    Math.max(MIN_GROWTH, growthRate - 0.05),
    discountRate + 0.02,
    Math.max(0, terminalGrowth - 0.01)
  );
  const bullTerminal = terminalGrowth + 0.005;
  const bull = scenario(
    freeCashFlow,
    shares,
    netDebt,
    currentPrice,
    "bull",
    Math.min(MAX_GROWTH, growthRate + 0.05),
    Math.max(bullTerminal + MIN_SPREAD, discountRate - 0.01),
    bullTerminal
  );

  const sensitivity: NonNullable<DcfResult["sensitivity"]> = [];
  for (const delta of [-0.01, 0, 0.01]) {
    for (const terminalDelta of [-0.005, 0, 0.005]) {
      const result = scenario(
        freeCashFlow,
        shares,
        netDebt,
        currentPrice,
        "base",
        growthRate,
        discountRate + delta,
        terminalGrowth + terminalDelta
      );
      sensitivity.push({
        discountRate: discountRate + delta,
        terminalGrowth: terminalGrowth + terminalDelta,
        intrinsicValuePerShare: result.intrinsicValuePerShare,
      });
    }
  }

  return {
    status: "available",
    method: "FCFF_DCF",
    symbol: input.symbol,
    currency: input.currency ?? "IDR",
    asOfDate: input.asOfDate ?? null,
    dataQuality:
      input.fcfBasis === "ttm" && rawGrowth !== null && currentPrice !== null
        ? "high"
        : "medium",
    assumptions: {
      baseFreeCashFlow: freeCashFlow,
      fcfBasis: input.fcfBasis,
      sharesOutstanding: shares,
      netDebt,
      currentPrice,
      revenueGrowthPct: growthRate * 100,
      discountRate,
      terminalGrowth,
      years: FORECAST_YEARS,
    },
    scenarios: { bear, base, bull },
    sensitivity,
    warnings,
  };
}

export interface DcfReportInput {
  symbol: string;
  sector?: string | null;
  industry?: string | null;
  companyName?: string | null;
  financials: FinancialHealthAnalysis;
  overview?: CompanyOverview;
  technical?: { lastPrice?: number | null };
  valuation?: ValuationData;
}

function trailingFreeCashFlow(
  financials: FinancialHealthAnalysis
): {
  value: number;
  basis: "ttm" | "annualized_quarter";
  warnings: string[];
} | null {
  const periods = financials.periods;
  if (periods.length >= 4) {
    const lastFour = periods.slice(-4);
    const values = lastFour.map((period) => finite(period.freeCashFlow));
    if (values.every((value): value is number => value !== null)) {
      return {
        value: values.reduce((sum, value) => sum + value, 0),
        basis: "ttm",
        warnings: [],
      };
    }
  }
  const latest = finite(financials.latest?.freeCashFlow);
  if (latest === null) return null;
  return {
    value: latest * 4,
    basis: "annualized_quarter",
    warnings: [
      "Riwayat FCF empat kuartal tidak lengkap; FCF kuartal terakhir disetahunkan (×4).",
    ],
  };
}

/**
 * Convert a quarterly report into a DCF input. Every assumption is visible in
 * the result; missing fields stay missing instead of being filled.
 */
export function buildDcfFromReport(input: DcfReportInput): DcfResult {
  const latest = input.financials.latest;
  if (!latest) {
    return unavailable(input.symbol, "Laporan keuangan terbaru tidak tersedia.");
  }

  const fcf = trailingFreeCashFlow(input.financials);
  if (!fcf) {
    return unavailable(input.symbol, "Free cash flow tidak tersedia.");
  }
  if (fcf.value <= 0) {
    return unavailable(
      input.symbol,
      fcf.basis === "ttm"
        ? "Free cash flow TTM negatif atau nol; DCF tidak bermakna."
        : "Free cash flow kuartalan negatif atau nol; DCF tidak bermakna."
    );
  }

  const currentPrice =
    finite(input.technical?.lastPrice) ??
    finite(input.valuation?.last_close_price);
  const reportedShares = finite(latest.sharesOutstanding);
  const listedShares = finite(input.overview?.listing_shares);
  const marketCapShares =
    finite(input.overview?.market_cap) &&
    currentPrice !== null &&
    currentPrice > 0
      ? input.overview!.market_cap! / currentPrice
      : null;
  const shares = reportedShares ?? listedShares ?? marketCapShares;
  if (shares === null) {
    return unavailable(input.symbol, "Jumlah saham beredar tidak tersedia.");
  }
  const totalDebt = finite(latest.totalDebt);
  const cash = finite(latest.cashAndEquivalents);
  const netDebt =
    totalDebt !== null && cash !== null ? totalDebt - cash : null;
  const warnings: string[] = [];
  if (reportedShares === null && listedShares === null && marketCapShares !== null) {
    warnings.push(
      "Jumlah saham diestimasi dari market cap dibagi harga pasar."
    );
  }

  const result = calculateDcf({
    symbol: input.symbol,
    sector: input.sector,
    industry: input.industry,
    companyName: input.companyName,
    freeCashFlow: fcf.value,
    fcfBasis: fcf.basis,
    sharesOutstanding: shares,
    netDebt,
    currentPrice,
    revenueGrowthPct: input.financials.yoyGrowth.revenuePct,
    currency: "IDR",
    asOfDate: input.financials.latestPeriodDate,
  });

  return {
    ...result,
    warnings: [...fcf.warnings, ...warnings, ...result.warnings],
  };
}
