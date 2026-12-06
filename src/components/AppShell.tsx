"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MinimalSidebar } from "@/components/chat/MinimalSidebar";
import { ChatSession } from "@/components/chat/types";
import { removeChatSession } from "@/components/chat/history-merge";
import { getWatchlistSymbols } from "@/lib/storage/history";
import {
  deleteAllServerSessions,
  deleteServerSession,
} from "@/lib/session/client";

const SESSIONS_KEY = "telaah_chat_sessions";

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(true);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const sessionsRef = useRef<ChatSession[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const refresh = () => {
    try {
      const parsed = JSON.parse(
        localStorage.getItem(SESSIONS_KEY) || "[]"
      ) as ChatSession[];
      sessionsRef.current = parsed;
      setSessions(parsed);
    } catch {
      sessionsRef.current = [];
      setSessions([]);
    }
    setWatchlist(getWatchlistSymbols());
  };

  useEffect(() => {
    refresh();
    // The drawer covers the page on phones, so it should start closed there.
    if (window.matchMedia("(max-width: 767px)").matches) setIsOpen(false);
    setActiveSessionId(new URLSearchParams(window.location.search).get("session"));
    window.addEventListener("storage", refresh);
    window.addEventListener("telaah:storage", refresh);
    window.addEventListener("telaah:sessions", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("telaah:storage", refresh);
      window.removeEventListener("telaah:sessions", refresh);
    };
  }, []);

  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) setIsOpen(false);
  }, [pathname]);

  const persist = (next: ChatSession[]) => {
    sessionsRef.current = next;
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(next));
    setSessions(next);
    window.dispatchEvent(new Event("telaah:sessions"));
  };

  const goHome = (query: string) => {
    if (window.matchMedia("(max-width: 767px)").matches) setIsOpen(false);
    setActiveSessionId(new URLSearchParams(query).get("session"));
    router.push(`/?${query}`);
    window.dispatchEvent(new CustomEvent("telaah:navigate", { detail: query }));
  };

  return (
    <div className="min-h-[100dvh] flex bg-[#f7f7f8] dark:bg-[#121214]">
      <MinimalSidebar
        isOpen={isOpen}
        onToggle={() => setIsOpen((value) => !value)}
        onNewChat={() => goHome(`newChat=${Date.now()}`)}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={(id) => goHome(`session=${encodeURIComponent(id)}`)}
        onTogglePinSession={(id) =>
          persist(
            sessionsRef.current.map((s) =>
              s.id === id ? { ...s, isPinned: !s.isPinned } : s
            )
          )
        }
        onDeleteSession={async (id) => {
          if (await deleteServerSession(id)) {
            persist(removeChatSession(sessionsRef.current, id));
          }
        }}
        watchlistSymbols={watchlist}
        onSelectSymbol={(symbol) => goHome(`symbol=${encodeURIComponent(symbol)}`)}
        onClearAllSessions={async () => {
          if (
            confirm("Apakah Anda yakin ingin menghapus seluruh riwayat obrolan?") &&
            (await deleteAllServerSessions())
          ) {
            persist([]);
          }
        }}
      />
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}
