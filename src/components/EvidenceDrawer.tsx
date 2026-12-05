"use client";

import React, { useState } from "react";
import { EvidenceRecord } from "@/lib/agent/types";
import type { GroundingReport } from "@/lib/agent/grounding";
import type { RetrievedDocument } from "@/lib/rag/types";
import {
  X,
  Database,
  Copy,
  Check,
  ExternalLink,
  Code,
  ShieldCheck,
} from "lucide-react";

interface EvidenceDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  evidenceRecords: EvidenceRecord[];
  toolCallTrace: Array<{
    endpoint: string;
    params: any;
    credits: number;
    timestamp: string;
    provider?: string;
  }>;
  selectedEvidenceId?: string | null;
  documents?: RetrievedDocument[];
  grounding?: GroundingReport;
}

export const EvidenceDrawer: React.FC<EvidenceDrawerProps> = ({
  isOpen,
  onClose,
  evidenceRecords,
  toolCallTrace,
  selectedEvidenceId,
  documents = [],
  grounding,
}) => {
  const [activeTab, setActiveTab] = useState<"records" | "documents" | "trace">(
    "records"
  );
  const [filterModule, setFilterModule] = useState<string>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredRecords =
    filterModule === "all"
      ? evidenceRecords
      : evidenceRecords.filter((r) => r.module === filterModule);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/70 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-2xl bg-white dark:bg-[#0b0b0c] border-l border-slate-200 dark:border-white/10 h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
        {/* Drawer Header */}
        <div className="p-5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between bg-slate-50 dark:bg-white/[0.03]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center border border-blue-500/20">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Evidence & Audit Drawer</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Transparansi 100% data mentah, parameter endpoint, dan jejak panggilan API.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] flex items-center justify-between text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveTab("records")}
              className={`px-3 py-1.5 rounded-lg font-medium transition ${
                activeTab === "records"
                  ? "bg-blue-600/30 text-blue-300 border border-blue-500/40"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              Evidence Records ({evidenceRecords.length})
            </button>
            <button
              onClick={() => setActiveTab("documents")}
              className={`px-3 py-1.5 rounded-lg font-medium transition ${
                activeTab === "documents"
                  ? "bg-emerald-600/30 text-emerald-300 border border-emerald-500/40"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              Dokumen ({documents.length})
            </button>
            <button
              onClick={() => setActiveTab("trace")}
              className={`px-3 py-1.5 rounded-lg font-medium transition ${
                activeTab === "trace"
                  ? "bg-blue-600/30 text-blue-300 border border-blue-500/40"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              Tool Call Trace ({toolCallTrace.length})
            </button>
          </div>

          {activeTab === "records" && (
            <select
              value={filterModule}
              onChange={(e) => setFilterModule(e.target.value)}
              className="bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 rounded-lg px-2.5 py-1 text-xs focus:outline-none"
            >
              <option value="all">Semua Modul</option>
              <option value="overview">Overview</option>
              <option value="financials">Financials</option>
              <option value="flowlens">FlowLens</option>
              <option value="technical">Technical</option>
              <option value="valuation">Valuation</option>
              <option value="events">Events</option>
              <option value="insider">Insider & Whale</option>
              <option value="commodity">Commodity Lens</option>
            </select>
          )}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === "records" ? (
            <div className="space-y-4">
              {filteredRecords.map((record) => {
                const isHighlighted = selectedEvidenceId === record.id;
                return (
                  <div
                    key={record.id}
                    id={record.id}
                    className={`p-4 rounded-xl border transition ${
                      isHighlighted
                        ? "bg-blue-950/40 border-blue-500 ring-1 ring-blue-500"
                        : "bg-slate-50 dark:bg-white/[0.03] border-slate-200 dark:border-white/10"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-blue-400">
                          #{record.id}
                        </span>
                        <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10">
                          {record.module}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">
                        {record.retrievedAt}
                      </span>
                    </div>

                    <div className="bg-slate-50 dark:bg-white/[0.04] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-700 dark:text-slate-300 mb-2 flex items-center justify-between">
                      <span className="truncate">{record.sourceEndpoint}</span>
                      <span className="text-slate-500 text-[10px] shrink-0 ml-2">
                        As of: {record.asOfDate}
                      </span>
                    </div>

                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed mb-3">
                      {record.summary}
                    </p>

                    {record.rawData && (
                      <div className="relative">
                        <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                          <span className="flex items-center gap-1 font-mono">
                            <Code className="w-3 h-3" /> Raw JSON Payload
                          </span>
                          <button
                            onClick={() =>
                              handleCopy(JSON.stringify(record.rawData, null, 2), record.id)
                            }
                            className="flex items-center gap-1 hover:text-slate-700 dark:text-slate-300 transition"
                          >
                            {copiedId === record.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-400">Tersalin!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Salin JSON
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="p-3 bg-slate-50 dark:bg-white/[0.04] rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-mono text-slate-500 dark:text-slate-400 overflow-x-auto max-h-48">
                          {JSON.stringify(record.rawData, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : activeTab === "documents" ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03]">
                <div className="flex items-center gap-2 mb-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Grounding & Sitasi
                  </span>
                </div>
                {grounding ? (
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <div>
                      Numeric grounding:{" "}
                      <b>{(grounding.numericGroundingRatio * 100).toFixed(1)}%</b>
                    </div>
                    <div>
                      Citation precision:{" "}
                      <b>{(grounding.citationPrecision * 100).toFixed(1)}%</b>
                    </div>
                    <div>
                      Evidence valid: <b>{grounding.citedEvidenceIds.length}</b>
                    </div>
                    <div>
                      Evidence tidak dikenal:{" "}
                      <b
                        className={
                          grounding.invalidEvidenceIds.length > 0
                            ? "text-rose-500"
                            : ""
                        }
                      >
                        {grounding.invalidEvidenceIds.length}
                      </b>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Belum ada metadata grounding untuk laporan ini.
                  </p>
                )}
                {grounding && grounding.ungroundedNumbers.length > 0 && (
                  <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">
                    Angka belum tertelusur:{" "}
                    {grounding.ungroundedNumbers.slice(0, 5).join(", ")}
                  </p>
                )}
              </div>

              {documents.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada dokumen pendukung pada laporan ini. Jalankan
                  pipeline indexing dokumen untuk filing/berita.
                </div>
              ) : (
                documents.map((document) => (
                  <div
                    key={document.evidenceId}
                    className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03]"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-xs font-bold text-emerald-500">
                        #{document.evidenceId}
                      </span>
                      <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10">
                        {document.kind ?? "document"}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {document.title}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {document.section}
                      {document.page ? ` · halaman ${document.page}` : ""}
                      {document.publishedAt
                        ? ` · ${document.publishedAt.slice(0, 10)}`
                        : ""}
                    </p>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed mt-2 line-clamp-4">
                      {document.parentText || document.text}
                    </p>
                    <div className="flex items-center justify-between mt-3 text-[10px]">
                      <a
                        href={document.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 text-blue-500 hover:text-blue-400"
                      >
                        <ExternalLink className="w-3 h-3" /> Sumber
                      </a>
                      <button
                        onClick={() =>
                          handleCopy(document.evidenceId, `doc-${document.evidenceId}`)
                        }
                        className="flex items-center gap-1 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                      >
                        {copiedId === `doc-${document.evidenceId}` ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> Salin ID
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="bg-slate-50 dark:bg-white/[0.03] p-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400">
                Jejak pemanggilan endpoint pasar untuk laporan ini. Menunjukkan sumber dan urutan pengambilan data.
              </div>

              {toolCallTrace.map((call, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-xs font-mono"
                >
                  <div className="flex items-center justify-between text-slate-700 dark:text-slate-300 mb-1">
                    <span className="font-semibold text-blue-400">GET {call.endpoint}</span>
                    <span className="text-zinc-400 text-[11px] font-bold">
                      {call.provider ? `Sumber: ${call.provider}` : "Open Data"}
                    </span>
                  </div>
                  {call.params && Object.keys(call.params).length > 0 && (
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      Params: {JSON.stringify(call.params)}
                    </div>
                  )}
                  <div className="text-[10px] text-slate-500 mt-1">
                    Timestamp: {call.timestamp}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
