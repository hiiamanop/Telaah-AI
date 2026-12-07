"use client";

import React, { useEffect, useState } from "react";
import type { LlmUsageSummary } from "@/lib/observability/llm-usage";
import type { AuthEvent } from "@/lib/auth/audit";

function formatNumber(value: number): string {
  return value.toLocaleString("id-ID");
}

function formatCost(value: number): string {
  if (value <= 0) return "$0";
  return `$${value.toFixed(4)}`;
}

function formatLatency(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(1)} s`;
  return `${Math.round(value)} ms`;
}

export default function OpsPage() {
  const [days, setDays] = useState(7);
  const [usage, setUsage] = useState<LlmUsageSummary | null>(null);
  const [authEvents, setAuthEvents] = useState<AuthEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    fetch(`/api/ops/llm-usage?days=${days}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Gagal memuat usage.");
        return data.usage as LlmUsageSummary;
      })
      .then((value) => {
        if (!cancelled) setUsage(value);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Gagal memuat usage.");
      });
    return () => {
      cancelled = true;
    };
  }, [days]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/events?limit=20", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        return response.ok && Array.isArray(data.events) ? (data.events as AuthEvent[]) : [];
      })
      .then((events) => {
        if (!cancelled) setAuthEvents(events);
      })
      .catch(() => {
        if (!cancelled) setAuthEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const totals = usage?.totals;

  return (
    <main id="main-content" className="min-h-[100dvh] bg-[#f7f7f8] dark:bg-[#121214] p-4 sm:p-6 overflow-y-auto">
      <div className="max-w-6xl mx-auto space-y-4">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-widest text-slate-400">Operations</p>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-white">LLM Usage &amp; Cost</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Token, latency, dan estimasi biaya per model/operation. Biaya memakai harga env jika diisi.
            </p>
          </div>
          <div className="flex gap-1">
            {[1, 7, 30].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setDays(value)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border transition ${
                  days === value
                    ? "bg-zinc-900 text-white border-zinc-900 dark:bg-white dark:text-black dark:border-white"
                    : "bg-white dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/10"
                }`}
              >
                {value}D
              </button>
            ))}
          </div>
        </header>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-500/10 dark:border-rose-500/20 p-3 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          {[
            ["Calls", totals ? formatNumber(totals.calls) : "-"],
            ["Total tokens", totals ? formatNumber(totals.totalTokens) : "-"],
            ["Prompt / completion", totals ? `${formatNumber(totals.promptTokens)} / ${formatNumber(totals.completionTokens)}` : "-"],
            ["Avg / p95 latency", totals ? `${formatLatency(totals.avgLatencyMs)} / ${formatLatency(totals.p95LatencyMs)}` : "-"],
            ["Estimated cost", totals ? formatCost(totals.costUsd) : "-"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-3">
              <p className="text-[10px] font-mono uppercase tracking-wide text-slate-400">{label}</p>
              <p className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white mt-1 truncate">{value}</p>
            </div>
          ))}
        </div>

        <div className="grid lg:grid-cols-2 gap-3">
          <section className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-black p-3">
            <h2 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-500 dark:text-slate-300 mb-2">By model</h2>
            <UsageTable
              rows={(usage?.byModel ?? []).map((row) => ({
                key: row.model,
                label: row.model,
                calls: row.calls,
                tokens: row.totalTokens,
                latency: row.avgLatencyMs,
                cost: row.costUsd,
              }))}
            />
          </section>
          <section className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-black p-3">
            <h2 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-500 dark:text-slate-300 mb-2">By operation</h2>
            <UsageTable
              rows={(usage?.byOperation ?? []).map((row) => ({
                key: row.operation,
                label: row.operation,
                calls: row.calls,
                tokens: row.totalTokens,
                latency: row.avgLatencyMs,
                cost: row.costUsd,
              }))}
            />
          </section>
        </div>

        <section className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-black p-3">
          <h2 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-500 dark:text-slate-300 mb-2">Recent calls</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="text-[10px] font-mono uppercase text-slate-400 border-b border-slate-200 dark:border-white/10">
                <tr>
                  <th className="py-1.5 pr-3">Time</th>
                  <th className="py-1.5 pr-3">Operation</th>
                  <th className="py-1.5 pr-3">Model</th>
                  <th className="py-1.5 pr-3 text-right">Tokens</th>
                  <th className="py-1.5 pr-3 text-right">Latency</th>
                  <th className="py-1.5 text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {(usage?.recent ?? []).map((event) => (
                  <tr key={event.id} className="text-slate-600 dark:text-slate-300">
                    <td className="py-1.5 pr-3 font-mono text-[10px] text-slate-400">
                      {new Date(event.timestamp).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="py-1.5 pr-3">{event.operation}</td>
                    <td className="py-1.5 pr-3 font-mono text-[10px]">{event.model}</td>
                    <td className="py-1.5 pr-3 text-right font-mono">{formatNumber(event.totalTokens ?? 0)}</td>
                    <td className="py-1.5 pr-3 text-right font-mono">{formatLatency(event.latencyMs)}</td>
                    <td className="py-1.5 text-right font-mono">{formatCost(event.costUsd)}</td>
                  </tr>
                ))}
                {(usage?.recent ?? []).length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-slate-400">
                      {usage ? "Belum ada usage tercatat." : "Memuat..."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-black p-3">
          <h2 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-500 dark:text-slate-300 mb-2">Login audit</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="text-[10px] font-mono uppercase text-slate-400 border-b border-slate-200 dark:border-white/10">
                <tr>
                  <th className="py-1.5 pr-3">Time</th>
                  <th className="py-1.5 pr-3">Email</th>
                  <th className="py-1.5 pr-3">Result</th>
                  <th className="py-1.5 pr-3">Reason</th>
                  <th className="py-1.5">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {authEvents.map((event, index) => (
                  <tr key={`${event.timestamp}-${index}`} className="text-slate-600 dark:text-slate-300">
                    <td className="py-1.5 pr-3 font-mono text-[10px] text-slate-400">
                      {new Date(event.timestamp).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="py-1.5 pr-3">{event.email || "-"}</td>
                    <td className={`py-1.5 pr-3 font-mono ${event.result === "success" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                      {event.result}
                    </td>
                    <td className="py-1.5 pr-3">{event.reason || "-"}</td>
                    <td className="py-1.5 font-mono text-[10px]">{event.ip || "-"}</td>
                  </tr>
                ))}
                {authEvents.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-slate-400">
                      Belum ada event login.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <p className="text-[10px] text-slate-400">
          Data disimpan di Redis selama 30 hari, dengan fallback memori per instance. Isi{" "}
          <code className="font-mono">LLM_INPUT_PRICE_PER_M</code> dan{" "}
          <code className="font-mono">LLM_OUTPUT_PRICE_PER_M</code> untuk estimasi biaya non-lokal.
        </p>
      </div>
    </main>
  );
}

function UsageTable({
  rows,
}: {
  rows: Array<{
    key: string;
    label: string;
    calls: number;
    tokens: number;
    latency: number;
    cost: number;
  }>;
}) {
  if (rows.length === 0) {
    return <p className="text-xs text-slate-400 py-2">Belum ada data.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[11px]">
        <thead className="text-[10px] font-mono uppercase text-slate-400 border-b border-slate-200 dark:border-white/10">
          <tr>
            <th className="py-1.5 pr-3">Name</th>
            <th className="py-1.5 pr-3 text-right">Calls</th>
            <th className="py-1.5 pr-3 text-right">Tokens</th>
            <th className="py-1.5 pr-3 text-right">Avg</th>
            <th className="py-1.5 text-right">Cost</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-white/5">
          {rows.map((row) => (
            <tr key={row.key} className="text-slate-600 dark:text-slate-300">
              <td className="py-1.5 pr-3 truncate max-w-[14rem]">{row.label}</td>
              <td className="py-1.5 pr-3 text-right font-mono">{formatNumber(row.calls)}</td>
              <td className="py-1.5 pr-3 text-right font-mono">{formatNumber(row.tokens)}</td>
              <td className="py-1.5 pr-3 text-right font-mono">{formatLatency(row.latency)}</td>
              <td className="py-1.5 text-right font-mono">{formatCost(row.cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
