"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MinimalSidebar } from "@/components/chat/MinimalSidebar";
import { ChatSession } from "@/components/chat/types";
import { getWatchlistSymbols } from "@/lib/storage/history";
import type { ChatEvent } from "@/lib/chat/events";
import type { ChatSessionSummary } from "@/lib/chat/store";
import {
  clearChatSessions,
  deleteChatSession,
  fetchChatSessions,
  patchChatSession,
  summaryToSession,
} from "@/lib/chat/client";

const SESSIONS_KEY = "telaah_chat_sessions";

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(true);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const activeSessionRef = useRef<string | null>(null);
  const goHomeRef = useRef<(query: string) => void>(() => {});
  const suppressedDeletes = useRef(new Map<string, number>());
  const suppressedClearAt = useRef(0);

  const refresh = () => {
    try {
      setSessions(JSON.parse(localStorage.getItem(SESSIONS_KEY) || "[]"));
    } catch {
      setSessions([]);
    }
    setWatchlist(getWatchlistSymbols());
  };

  useEffect(() => {
    if (pathname === "/login") return;
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled) setUserEmail(data?.email ?? null);
      })
      .catch(() => {
        if (!cancelled) setUserEmail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  useEffect(() => {
    if (pathname === "/login") return;
    let cancelled = false;
    fetchChatSessions()
      .then((summaries) => {
        if (cancelled) return;
        if (summaries.length > 0) {
          const list = summaries.map(summaryToSession);
          setSessions(list);
          try {
            localStorage.setItem(SESSIONS_KEY, JSON.stringify(list));
          } catch {
            // display cache only
          }
        } else {
          refresh();
        }
      })
      .catch(() => {
        if (!cancelled) refresh();
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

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

  useEffect(() => {
    activeSessionRef.current = activeSessionId;
  }, [activeSessionId]);

  goHomeRef.current = goHome;

  useEffect(() => {
    if (pathname === "/login") return;
    const source = new EventSource("/api/chat/events");

    const handleChatEvent = (raw: MessageEvent) => {
      let event: ChatEvent;
      try {
        event = JSON.parse(raw.data) as ChatEvent;
      } catch {
        return;
      }

      if (event.type === "session_deleted") {
        const suppressedAt = suppressedDeletes.current.get(event.sessionId);
        if (suppressedAt && Date.now() - suppressedAt < 10_000) {
          suppressedDeletes.current.delete(event.sessionId);
          return;
        }
        setSessions((prev) =>
          prev.filter((session) => session.id !== event.sessionId)
        );
        window.dispatchEvent(
          new CustomEvent("telaah:session-deleted", {
            detail: event.sessionId,
          })
        );
        if (activeSessionRef.current === event.sessionId) {
          goHomeRef.current(`newChat=${Date.now()}`);
        }
        return;
      }

      if (event.type === "session_pinned") {
        setSessions((prev) =>
          prev.map((session) =>
            session.id === event.sessionId
              ? { ...session, isPinned: event.isPinned }
              : session
          )
        );
        window.dispatchEvent(
          new CustomEvent("telaah:session-pinned", {
            detail: { id: event.sessionId, isPinned: event.isPinned },
          })
        );
        return;
      }

      if (event.type === "session_saved" && event.summary) {
        const summary: ChatSessionSummary = event.summary;
        setSessions((prev) => {
          const exists = prev.some((session) => session.id === summary.id);
          const next = exists
            ? prev.map((session) =>
                session.id === summary.id
                  ? { ...session, ...summaryToSession(summary) }
                  : session
              )
            : [summaryToSession(summary), ...prev];
          try {
            localStorage.setItem(SESSIONS_KEY, JSON.stringify(next));
          } catch {
            // display cache only
          }
          return next;
        });
        return;
      }

      if (event.type === "sessions_cleared") {
        if (Date.now() - suppressedClearAt.current < 10_000) {
          suppressedClearAt.current = 0;
          return;
        }
        setSessions([]);
        try {
          localStorage.removeItem(SESSIONS_KEY);
        } catch {
          // ignore
        }
        window.dispatchEvent(new Event("telaah:sessions-cleared"));
        if (activeSessionRef.current) {
          goHomeRef.current(`newChat=${Date.now()}`);
        }
      }
    };

    source.addEventListener("chat", handleChatEvent as EventListener);
    return () => source.close();
  }, [pathname]);

  const handleDeleteSession = async (id: string) => {
    suppressedDeletes.current.set(id, Date.now());
    const next = sessions.filter((session) => session.id !== id);
    persist(next);
    window.dispatchEvent(new CustomEvent("telaah:session-deleted", { detail: id }));
    try {
      await deleteChatSession(id);
    } catch (error) {
      console.warn("Gagal menghapus sesi di server:", error);
    }
    if (activeSessionId === id) {
      goHome(`newChat=${Date.now()}`);
    }
  };

  const handleTogglePinSession = (id: string) => {
    const target = sessions.find((session) => session.id === id);
    const isPinned = !target?.isPinned;
    persist(
      sessions.map((session) =>
        session.id === id ? { ...session, isPinned } : session
      )
    );
    window.dispatchEvent(
      new CustomEvent("telaah:session-pinned", { detail: { id, isPinned } })
    );
    void patchChatSession(id, { isPinned }).catch((error) => {
      console.warn("Gagal menyimpan pin sesi:", error);
    });
  };

  const handleClearAllSessions = async () => {
    if (!confirm("Apakah Anda yakin ingin menghapus seluruh riwayat obrolan?")) {
      return;
    }
    suppressedClearAt.current = Date.now();
    try {
      await clearChatSessions();
    } catch (error) {
      console.warn("Gagal menghapus riwayat obrolan di server:", error);
    }
    setSessions([]);
    try {
      localStorage.removeItem(SESSIONS_KEY);
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event("telaah:sessions-cleared"));
    goHome(`newChat=${Date.now()}`);
  };

  if (pathname === "/login") {
    return <>{children}</>;
  }

  return (
    <div className="min-h-[100dvh] flex bg-[#f7f7f8] dark:bg-[#121214]">
      <MinimalSidebar
        isOpen={isOpen}
        onToggle={() => setIsOpen((value) => !value)}
        onNewChat={() => goHome(`newChat=${Date.now()}`)}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={(id) => goHome(`session=${encodeURIComponent(id)}`)}
        onTogglePinSession={handleTogglePinSession}
        onDeleteSession={handleDeleteSession}
        watchlistSymbols={watchlist}
        onSelectSymbol={(symbol) => goHome(`symbol=${encodeURIComponent(symbol)}`)}
        onClearAllSessions={handleClearAllSessions}
        userEmail={userEmail}
      />
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}
