"use client";

import React from "react";
import { Calculator, Info, ShieldAlert, TrendingDown, TrendingUp } from "lucide-react";
import type { DcfResult, DcfScenarioName } from "@/lib/quant/dcf";

interface DcfModuleProps {
  dcf?: DcfResult;
}

function formatRupiah(value: number, digits = 0): string {
  return `Rp ${value.toLocaleString("id-ID", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })}`;
}

function formatCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `Rp ${(value / 1e12).toFixed(2)} T`;
  if (abs >= 1e9) return `Rp ${(value / 1e9).toFixed(1)} M`;
  return formatRupiah(value);
}

function formatSignedPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "-";
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

const scenarioTone: Record<
  DcfScenarioName,
  { label: string; className: string; icon: React.ElementType }
> = {
  bear: {
    label: "Bear",
    className: "border-rose-500/30 bg-rose-500/5 text-rose-600 dark:text-rose-400",
    icon: TrendingDown,
  },
  base: {
    label: "Base",
    className: "border-emerald-500/30 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400",
    icon: Calculator,
  },
  bull: {
    label: "Bull",
    className: "border-sky-500/30 bg-sky-500/5 text-sky-600 dark:text-sky-400",
    icon: TrendingUp,
  },
};

export const DcfModule: React.FC<DcfModuleProps> = ({ dcf }) => {
  if (!dcf || dcf.status === "unavailable" || !dcf.scenarios || !dcf.assumptions) {
    return (
      <div className="bg-white dark:bg-black rounded-lg border border-slate-200 dark:border-slate-800/80 p-4 shadow-2xs space-y-2 transition-colors">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-slate-500" />
          <h3 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-900 dark:text-slate-100">
            DCF Intrinsic Value
          </h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {dcf?.reason ?? "DCF belum dihitung untuk emiten ini."}
        </p>
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          Telaah tidak mengarang nilai intrinsik saat input kunci tidak tersedia.
        </p>
      </div>
    );
  }

  const { assumptions } = dcf;
  const scenarioOrder: DcfScenarioName[] = ["bear", "base", "bull"];
  return (
    <div className="bg-white dark:bg-black rounded-lg border border-slate-200 dark:border-slate-800/80 p-4 shadow-2xs space-y-4 transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              DCF Intrinsic Value
            </h3>
            <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-slate-500/10 text-slate-600 dark:text-slate-300 border border-slate-500/30">
              {dcf.method}
            </span>
            <span
              className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded border ${
                dcf.dataQuality === "high"
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                  : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
              }`}
            >
              Data {dcf.dataQuality}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Proyeksi FCFF 5 tahun • {assumptions.fcfBasis === "ttm" ? "FCF TTM" : "FCF kuartal disetahunkan"} •
            {" "}asumsi eksplisit, bukan target harga.
          </p>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            Base / saham
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatRupiah(dcf.scenarios.base.intrinsicValuePerShare)}
          </div>
          <div
            className={`text-xs font-mono font-bold tabular-nums ${
              (dcf.scenarios.base.upsidePct ?? 0) >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {formatSignedPct(dcf.scenarios.base.upsidePct)} vs harga
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {scenarioOrder.map((name) => {
          const scenario = dcf.scenarios![name];
          const tone = scenarioTone[name];
          const Icon = tone.icon;
          return (
            <div key={name} className={`rounded-md border p-3 ${tone.className}`}>
              <div className="flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5" />
                <span className="text-[10px] uppercase font-bold tracking-wider">
                  {tone.label}
                </span>
              </div>
              <div className="text-sm font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {formatRupiah(scenario.intrinsicValuePerShare)}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {formatSignedPct(scenario.upsidePct)} • growth {(scenario.growthRate * 100).toFixed(1)}%
              </div>
              <div className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                discount {(scenario.discountRate * 100).toFixed(1)}% • terminal {(scenario.terminalGrowth * 100).toFixed(1)}%
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
          <div className="text-[10px] font-mono uppercase text-slate-400">FCF dasar</div>
          <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
            {formatCompact(assumptions.baseFreeCashFlow)}
          </div>
        </div>
        <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
          <div className="text-[10px] font-mono uppercase text-slate-400">Net debt</div>
          <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
            {formatCompact(assumptions.netDebt)}
          </div>
        </div>
        <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
          <div className="text-[10px] font-mono uppercase text-slate-400">Growth</div>
          <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
            {assumptions.revenueGrowthPct.toFixed(1)}%
          </div>
        </div>
        <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
          <div className="text-[10px] font-mono uppercase text-slate-400">Saham</div>
          <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
            {(assumptions.sharesOutstanding / 1e9).toFixed(2)} M
          </div>
        </div>
      </div>

      {dcf.warnings.length > 0 && (
        <div className="flex gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-2">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
          <ul className="text-[11px] text-amber-700 dark:text-amber-400 space-y-0.5">
            {dcf.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <p>
          Skenario bear/base/bull adalah sensitivitas asumsi, bukan rekomendasi atau
          jaminan nilai. Perubahan discount rate dan terminal growth dapat mengubah
          hasil secara material.
        </p>
      </div>
    </div>
  );
};
