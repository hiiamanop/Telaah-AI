"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Database } from "lucide-react";
import type { NumericCitation } from "@/lib/agent/grounding";
import type { EvidenceRecord } from "@/lib/agent/types";

interface CitationBadgeProps {
  raw: string;
  citation: NumericCitation;
  evidenceById: Map<string, EvidenceRecord>;
  onSelectEvidence?: (evidenceId: string) => void;
}

interface PopoverPosition {
  left: number;
  top: number;
  above: boolean;
  width: number;
}

export function CitationBadge({
  raw,
  citation,
  evidenceById,
  onSelectEvidence,
}: CitationBadgeProps) {
  const id = useId();
  const popoverId = `citation-popover-${id}`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);
  const pinnedRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);

  const clearCloseTimer = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const updatePosition = useCallback(() => {
    const node = buttonRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 24);
    const half = width / 2;
    const left = Math.min(
      Math.max(rect.left + rect.width / 2, half + 12),
      window.innerWidth - half - 12
    );
    const above = rect.top > 220;
    setPosition({
      left,
      top: above ? rect.top - 8 : rect.bottom + 8,
      above,
      width,
    });
  }, []);

  const showPopover = () => {
    clearCloseTimer();
    updatePosition();
    setOpen(true);
  };

  const hidePopoverSoon = () => {
    clearCloseTimer();
    if (pinnedRef.current) return;
    closeTimer.current = window.setTimeout(() => setOpen(false), 140);
  };

  useEffect(() => {
    if (!open) return;
    const onScroll = () => updatePosition();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        pinnedRef.current = false;
        setOpen(false);
      }
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
      document.removeEventListener("keydown", onKeyDown);
      clearCloseTimer();
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      pinnedRef.current = false;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const records = citation.evidenceIds
    .map((evidenceId) => evidenceById.get(evidenceId))
    .filter((record): record is EvidenceRecord => Boolean(record))
    .slice(0, 3);
  const hiddenCount = Math.max(0, citation.evidenceIds.length - records.length);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Lihat sumber angka ${raw}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onMouseEnter={showPopover}
        onMouseLeave={hidePopoverSoon}
        onFocus={showPopover}
        onBlur={hidePopoverSoon}
        onClick={(event) => {
          event.stopPropagation();
          pinnedRef.current = !pinnedRef.current;
          if (pinnedRef.current) showPopover();
          else hidePopoverSoon();
        }}
        className="ml-0.5 inline-flex cursor-help align-super text-indigo-600 transition-colors hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
      >
        <Database className="h-2.5 w-2.5" strokeWidth={2.4} />
      </button>

      {open &&
        position &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label={`Sumber angka ${raw}`}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={hidePopoverSoon}
            onFocus={clearCloseTimer}
            onBlur={hidePopoverSoon}
            style={{
              position: "fixed",
              left: position.left,
              top: position.top,
              width: position.width,
              transform: position.above
                ? "translate(-50%, -100%)"
                : "translate(-50%, 0)",
            }}
            className="z-[90] max-w-[calc(100vw-24px)] rounded-xl border border-white/10 bg-[#0f1219] p-3 text-left shadow-2xl shadow-black/70"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-2">
              <div className="min-w-0">
                <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-indigo-300">
                  Sumber angka
                </div>
                <div className="mt-0.5 truncate text-[13px] font-semibold text-white">
                  {raw}
                </div>
              </div>
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
            </div>

            <div className="mt-2 space-y-2">
              {records.length > 0 ? (
                records.map((record) => (
                  <div
                    key={record.id}
                    className="rounded-lg border border-white/5 bg-white/[0.04] px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9px] font-bold uppercase tracking-wide text-emerald-300">
                        {record.module}
                      </span>
                      <span className="shrink-0 font-mono text-[9px] text-slate-500">
                        {record.asOfDate}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-3 text-[10px] leading-relaxed text-slate-300">
                      {record.summary}
                    </p>
                    <p className="mt-1 truncate font-mono text-[9px] text-slate-500">
                      {record.sourceEndpoint}
                    </p>
                  </div>
                ))
              ) : (
                <div className="rounded-lg border border-white/5 bg-white/[0.04] px-2.5 py-2 text-[10px] leading-relaxed text-slate-400">
                  {citation.evidenceIds.join(", ")}
                </div>
              )}
            </div>

            {hiddenCount > 0 && (
              <p className="mt-2 text-[9px] text-slate-500">
                +{hiddenCount} sumber lain tersedia di evidence.
              </p>
            )}

            {citation.modules.length > 0 && (
              <p className="mt-2 truncate text-[9px] text-slate-500">
                Modul: {citation.modules.join(", ")}
              </p>
            )}

            {onSelectEvidence && citation.evidenceIds[0] && (
              <button
                type="button"
                onClick={() => {
                  pinnedRef.current = false;
                  setOpen(false);
                  onSelectEvidence(citation.evidenceIds[0]);
                }}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-400/25 bg-indigo-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-indigo-200 transition hover:bg-indigo-500/20"
              >
                Buka evidence lengkap
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
