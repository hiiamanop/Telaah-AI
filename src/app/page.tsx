"use client";

import React, { useState, useEffect, useRef } from "react";
import { useI18n } from "@/lib/i18n/context";
import { Header, MarketIndexItem } from "@/components/Header";
import { InputStation } from "@/components/InputStation";
import { ReportHeader } from "@/components/ReportHeader";
import { ClaimCards } from "@/components/ClaimCards";
import { FlowLensModule } from "@/components/FlowLensModule";
import { FinancialModule } from "@/components/FinancialModule";
import { TechnicalModule } from "@/components/TechnicalModule";
import { PeerLensModule } from "@/components/PeerLensModule";
import { DcfModule } from "@/components/DcfModule";
import { EventsModule } from "@/components/EventsModule";
import { InsiderWhaleRadar } from "@/components/InsiderWhaleRadar";
import { CommodityLensModule } from "@/components/CommodityLensModule";
import { HistoryWatchlistBar } from "@/components/HistoryWatchlistBar";
import { EvidenceDrawer } from "@/components/EvidenceDrawer";
import { ShareModal } from "@/components/ShareModal";
import { ChatFeed } from "@/components/chat/ChatFeed";
import { ChatInput } from "@/components/chat/ChatInput";
import { JargonBusterModal } from "@/components/retail/JargonBusterModal";
import { DividendCalculatorModal } from "@/components/retail/DividendCalculatorModal";
import { ShareAlphaCardModal } from "@/components/retail/ShareAlphaCardModal";
import { TradingPlanModal } from "@/components/retail/TradingPlanModal";
import { ChatMessage, ChatSession } from "@/components/chat/types";
import {
  createServerSessionId,
  deleteAllServerSessions,
  deleteServerSession,
  fetchServerSession,
  fetchServerSessions,
  saveSessionDisplay,
} from "@/lib/session/client";
import {
  chooseInitialSession,
  mergeServerSessions,
  removeChatSession,
  toChatMessages,
} from "@/components/chat/history-merge";
import {
  fromDisplayMessages,
  mergeDisplayOverlay,
  selectReportTurn,
  toDisplayMessages,
} from "@/components/chat/display";
import { AnalysisMode, CompanyIntelligenceReport } from "@/lib/agent/types";
import { extractValuationMultiples } from "@/lib/sectors/types";
import { searchEmiten, IDXCompany } from "@/lib/sectors/companies";
import { CompanyLogo } from "@/components/CompanyLogo";
import { MinimalSidebar } from "@/components/chat/MinimalSidebar";
import {
  detectComparisonIntent,
  detectNewTargetSymbol,
} from "@/lib/agent/chat-router";
import {
  saveReportToHistory,
  getHistory,
  getReportFromCache,
  clearHistory,
  removeHistoryItem,
  getWatchlistSymbols,
  isReportCacheCompatible,
} from "@/lib/storage/history";
import { ExecutiveSummary } from "@/components/retail/ExecutiveSummary";
import { extractDividendInfo } from "@/lib/quant/dividends";
import {
  AlertCircle,
  HelpCircle,
  LayoutDashboard,
  CandlestickChart as CandleIcon,
  Radar,
  Pickaxe,
  FileSpreadsheet,
  Bot,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Terminal,
  Search,
  BarChart3,
  Scale,
  CheckCircle2,
  Sparkles,
} from "lucide-react";

type DashboardTab = "overview" | "financials" | "flow" | "technical" | "peers" | "claims" | "commodity" | "all";

export default function Home() {
  const { t } = useI18n();
  const [symbolParam, setSymbolParam] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSymbolParam(params.get("symbol"));
  }, []);
  // Split pane: Copilot dock visibility
  const [isCopilotOpen, setIsCopilotOpen] = useState(true);

  // Chat Sessions & Messages State
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const sessionsRef = useRef<ChatSession[]>([]);
  const activeSessionIdRef = useRef<string | null>(null);
  const sessionCreationRef = useRef<Promise<string | null> | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Browser storage must be hydrated after mount to keep server/client HTML identical.
  const [sidebarHistory, setSidebarHistory] = useState<ReturnType<typeof getHistory>>([]);
  const [sidebarWatchlist, setSidebarWatchlist] = useState<string[]>([]);

  const setActiveChatSession = (id: string | null) => {
    activeSessionIdRef.current = id;
    setActiveSessionId(id);
  };

  // Active Report State
  const [report, setReport] = useState<CompanyIntelligenceReport | null>(null);
  // Kanvas Copilot Dock Messages (terpisah khusus emiten aktif di kanvas)
  const [copilotMessages, setCopilotMessages] = useState<ChatMessage[]>([]);
  const [isCopilotLoading, setIsCopilotLoading] = useState(false);
  const [copilotLoadingStage, setCopilotLoadingStage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState("");
  const [isWorkstationLoading, setIsWorkstationLoading] = useState(false);
  const [workstationLoadingStage, setWorkstationLoadingStage] = useState("");
  const [loadingEmitenSymbol, setLoadingEmitenSymbol] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Dashboard Active Tab
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");

  // Ambiguity confirmation state
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [candidateSymbol, setCandidateSymbol] = useState("");
  const [pendingPrompt, setPendingPrompt] = useState("");
  const [pendingMode, setPendingMode] = useState<AnalysisMode>("full");

  // Drawers & Modals
  const [isEvidenceOpen, setIsEvidenceOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isJargonOpen, setIsJargonOpen] = useState(false);
  const [isDividendOpen, setIsDividendOpen] = useState(false);
  const [isShareCardOpen, setIsShareCardOpen] = useState(false);
  const [isTradingPlanOpen, setIsTradingPlanOpen] = useState(false);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(null);

  // Quick Command Search Dialog state (⌘K)
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [modalSearchText, setModalSearchText] = useState("");
  const modalSearchInputRef = useRef<HTMLInputElement>(null);

  // Minimalist Left Sidebar State
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [viewMode, setViewMode] = useState<"chat" | "terminal">("chat");

  // Trigger from example pills
  const [promptValue, setPromptValue] = useState("");
  const [modeValue, setModeValue] = useState<AnalysisMode>("full");

  // Live Market Ribbon state
  const [marketIndices, setMarketIndices] = useState<MarketIndexItem[]>([
    { name: "IHSG", code: "COMPOSITE", price: "6.541,4", change: "-0.73%", isPositive: false },
    { name: "Brent Crude", code: "BRENT", price: "$109.80", change: "+2.85%", isPositive: true, unit: "/barel" },
    { name: "USD/IDR", code: "USDIDR", price: "Rp 17.585", change: "+0.45%", isPositive: false },
    { name: "Newcastle Coal", code: "COAL", price: "$148.50", change: "+1.65%", isPositive: true, unit: "/ton" },
    { name: "LME Nickel", code: "NICKEL", price: "$17,670", change: "+1.20%", isPositive: true, unit: "/ton" },
    { name: "COMEX Gold", code: "GOLD", price: "$2,742.5", change: "+1.10%", isPositive: true, unit: "/oz" },
    { name: "LME Copper", code: "COPPER", price: "$13,066", change: "+0.85%", isPositive: true, unit: "/ton" },
  ]);
  const [marketAsOfDate, setMarketAsOfDate] = useState<string>("");

  // Fetch live market overview from the open market data source on mount & poll every 1 hour
  useEffect(() => {
    const fetchMarket = () => {
      fetch("/api/market-overview")
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.indices)) {
            setMarketIndices(data.indices);
            if (data.asOfDate) setMarketAsOfDate(data.asOfDate);
          }
        })
        .catch(() => {});
    };

    fetchMarket();
    const interval = setInterval(fetchMarket, 60 * 60 * 1000); // Poll every 1 hour
    return () => clearInterval(interval);
  }, []);

  // Global Keyboard Shortcuts (⌘K search, ⌘J toggle copilot, Esc close modals)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen(true);
        setTimeout(() => modalSearchInputRef.current?.focus(), 50);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        // ⌘J switches between Chat and Terminal Workstation seamlessly
        setViewMode((prev) => (prev === "terminal" ? "chat" : "terminal"));
      }
      if (e.key === "Escape") {
        setIsSearchOpen(false);
        setIsEvidenceOpen(false);
        setIsShareOpen(false);
        setIsJargonOpen(false);
        setIsDividendOpen(false);
        setIsShareCardOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Initial load: restore latest viewed report & chat sessions
  useEffect(() => {
    const history = getHistory();
    setSidebarHistory(history);
    setSidebarWatchlist(getWatchlistSymbols());

    try {
      const savedSessions = localStorage.getItem("telaah_chat_sessions");
      if (savedSessions) {
        const parsed = JSON.parse(savedSessions);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const sanitized: ChatSession[] = parsed.map((session: ChatSession) => ({
            ...session,
            report:
              session.report && isReportCacheCompatible(session.report)
                ? session.report
                : null,
          }));
          const requestedId = new URLSearchParams(window.location.search).get("session");
          if (
            requestedId &&
            !parsed.some((session: ChatSession) => session.id === requestedId)
          ) {
            // Let server hydration resolve the deep link instead of rewriting
            // it to an unrelated local chat.
            sessionsRef.current = parsed;
            setSessions(parsed);
            return;
          }
          const selected = (requestedId && parsed.find((session: ChatSession) => session.id === requestedId)) || parsed[0];
          sessionsRef.current = parsed;
          setSessions(parsed);
          setActiveChatSession(selected.id);
          setMessages(selected.messages || []);
          if (selected.report) setReport(selected.report);
          if (typeof window !== "undefined") {
            const currentUrl = new URL(window.location.href);
            if (currentUrl.searchParams.get("session") !== selected.id && !currentUrl.searchParams.has("symbol")) {
              currentUrl.searchParams.set("session", selected.id);
              currentUrl.searchParams.delete("newChat");
              window.history.replaceState(null, "", currentUrl.toString());
            }
          }
          return;
        }
      }
    } catch (e) {}

    // Fallback: check history for report
    if (history.length > 0 && !report) {
      const latest = getReportFromCache(history[0].symbol);
      if (latest) {
        setReport(latest);
      }
    }
  }, []);

  // AppShell mutates the shared session store for delete/clear actions.
  useEffect(() => {
    const syncSessions = () => {
      try {
        const parsed = JSON.parse(
          localStorage.getItem("telaah_chat_sessions") || "[]"
        );
        if (!Array.isArray(parsed)) return;
        sessionsRef.current = parsed;
        setSessions(parsed);
        const currentId = activeSessionIdRef.current;
        if (currentId && !parsed.some((session) => session.id === currentId)) {
          setActiveChatSession(null);
          setMessages([]);
          setReport(null);
          if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            if (url.searchParams.get("session") === currentId) {
              url.searchParams.delete("session");
              window.history.replaceState(null, "", url.toString());
            }
          }
        }
      } catch {
        // Keep the current view if storage is malformed.
      }
    };
    window.addEventListener("telaah:sessions", syncSessions);
    return () => window.removeEventListener("telaah:sessions", syncSessions);
  }, []);

  // Hydrate the session list from the server; local entries remain the rich
  // display cache for cards/images.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const serverSessions = await fetchServerSessions();
      if (cancelled || serverSessions.length === 0) return;
      const merged = mergeServerSessions(
        serverSessions,
        sessionsRef.current
      );
      persistSessions(merged);
      const requestedId = new URLSearchParams(window.location.search).get(
        "session"
      );
      const first = chooseInitialSession(
        merged,
        activeSessionIdRef.current,
        requestedId
      );
      if (first) {
        setActiveChatSession(first.id);
        setMessages(first.messages);
        setReport(first.report ?? null);
        if (typeof window !== "undefined") {
          const url = new URL(window.location.href);
          if (
            !url.searchParams.has("symbol") &&
            url.searchParams.get("session") !== first.id
          ) {
            url.searchParams.set("session", first.id);
            url.searchParams.delete("newChat");
            window.history.replaceState(null, "", url.toString());
          }
        }
      }
      const hydratedActiveId = activeSessionIdRef.current;
      const activeSession = hydratedActiveId
        ? merged.find((session) => session.id === hydratedActiveId)
        : null;
      if (activeSession) {
        void hydrateSession(
          activeSession.id,
          activeSession.messages
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Handle URL ?symbol= query parameter (e.g. redirected from Watchlist)
  useEffect(() => {
    if (symbolParam) {
      handleSelectEmitenDirect(symbolParam);
    }
  }, [symbolParam]);

  const createChatSession = async (): Promise<string | null> => {
    if (sessionCreationRef.current) return sessionCreationRef.current;

    const task = (async () => {
      const id = await createServerSessionId();
      if (!id) {
        setErrorMessage("Gagal membuat sesi obrolan. Silakan coba lagi.");
        return null;
      }
      const newSession: ChatSession = {
        id,
        title: "Obrolan Baru",
        date: new Date().toLocaleDateString("id-ID"),
        messages: [],
        report: null,
        displayEpoch: 0,
      };
      persistSessions([
        newSession,
        ...sessionsRef.current.filter((session) => session.id !== id),
      ]);
      setActiveChatSession(id);
      return id;
    })();

    sessionCreationRef.current = task;
    try {
      return await task;
    } finally {
      if (sessionCreationRef.current === task) {
        sessionCreationRef.current = null;
      }
    }
  };

  const ensureChatSessionId = async (): Promise<string | null> => {
    const currentId = activeSessionIdRef.current;
    if (currentId && sessionsRef.current.some((session) => session.id === currentId)) {
      return currentId;
    }
    return createChatSession();
  };

  const hydrateSession = async (
    sessionId: string,
    fallbackMessages: ChatMessage[]
  ) => {
    const snapshot = await fetchServerSession(sessionId);
    const serverMessages = snapshot
      ? toChatMessages(snapshot.messages)
      : [];
    const richMessages = snapshot
      ? fromDisplayMessages(snapshot.displayMessages)
      : [];
    const baseMessages = snapshot ? serverMessages : fallbackMessages;
    const merged = mergeDisplayOverlay(baseMessages, richMessages);

    const updated = sessionsRef.current.map((session) =>
      session.id === sessionId
        ? {
            ...session,
            messages: merged,
            displayEpoch: snapshot?.displayEpoch ?? session.displayEpoch,
          }
        : session
    );
    persistSessions(updated);
    if (activeSessionIdRef.current === sessionId) {
      setMessages(merged);
    }
  };

  // Copilot contextual chat khusus emiten aktif di kanvas
  const handleCopilotSend = async (userText: string) => {
    if (!report || !isReportCacheCompatible(report)) return;
    const chatSessionId = await ensureChatSessionId();
    if (!chatSessionId) return;
    const timeStr = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    const userMsg: ChatMessage = {
      id: "u_cop_" + Date.now(),
      sender: "user",
      text: userText,
      timestamp: timeStr,
    };
    const nextCopilotMsgs = [...copilotMessages, userMsg];
    setCopilotMessages(nextCopilotMsgs);
    setIsCopilotLoading(true);
    setCopilotLoadingStage(`Menganalisis data ${report.symbol}...`);

    try {
      const historyPayload = copilotMessages.slice(-6).map((m) => ({
        role: m.sender === "user" ? ("user" as const) : ("assistant" as const),
        text: m.text,
      }));

      const qaRes = await fetch("/api/qa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: userText,
          report,
          history: historyPayload,
          sessionId: chatSessionId,
        }),
      });
      const qaData = await qaRes.json();
      if (!qaRes.ok) {
        throw new Error(qaData.error || "Gagal memproses pertanyaan.");
      }
      const botReply: ChatMessage = {
        id: "b_cop_" + Date.now(),
        sender: "assistant",
        text: qaData.answer || `Informasi mengenai ${report.symbol} telah diperbarui.`,
        timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      };
      setCopilotMessages([...nextCopilotMsgs, botReply]);
    } catch (err: any) {
      const botReply: ChatMessage = {
        id: "b_cop_" + Date.now(),
        sender: "assistant",
        text: `Kendala: ${err.message || "Gagal memproses pertanyaan"}.`,
        timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      };
      setCopilotMessages([...nextCopilotMsgs, botReply]);
    } finally {
      setIsCopilotLoading(false);
      setCopilotLoadingStage("");
    }
  };
  const persistSessions = (updatedSessions: ChatSession[]) => {
    sessionsRef.current = updatedSessions;
    setSessions(updatedSessions);
    try {
      localStorage.setItem("telaah_chat_sessions", JSON.stringify(updatedSessions));
      window.dispatchEvent(new Event("telaah:sessions"));
    } catch (e: any) {
      try {
        const sanitized = updatedSessions.slice(0, 10).map((s) => ({
          ...s,
          messages: s.messages.map((m) => {
            if (m.images && m.images.length > 0) {
              return { ...m, images: m.images.slice(0, 1) };
            }
            return m;
          }),
        }));
        localStorage.setItem("telaah_chat_sessions", JSON.stringify(sanitized));
        window.dispatchEvent(new Event("telaah:sessions"));
      } catch (err2) {
        console.warn("Storage quota limit reached:", err2);
      }
    }
  };

  const handleNewChat = async () => {
    const newSessionId = await createChatSession();
    if (!newSessionId) return;
    setMessages([]);
    setReport(null); // Reset konteks emiten global
    setViewMode("chat");
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("session", newSessionId);
      url.searchParams.delete("newChat");
      window.history.replaceState(null, "", url.toString());
    }
  };

  const handleSelectSession = (sessionId: string) => {
    const session = sessionsRef.current.find((s) => s.id === sessionId);
    if (session) {
      setActiveChatSession(session.id);
      setMessages(session.messages);
      void hydrateSession(session.id, session.messages);
      setReport(
        session.report && isReportCacheCompatible(session.report)
          ? session.report
          : null
      );
      setViewMode("chat"); // Pastikan selalu kembali ke tampilan history chat utama
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("session", session.id);
        url.searchParams.delete("newChat");
        window.history.replaceState(null, "", url.toString());
      }
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!(await deleteServerSession(sessionId))) return;
    const updated = removeChatSession(sessionsRef.current, sessionId);
    persistSessions(updated);
    if (activeSessionIdRef.current === sessionId) {
      if (updated.length > 0) {
        setActiveChatSession(updated[0].id);
        setMessages(updated[0].messages);
        if (updated[0].report) setReport(updated[0].report);
        void hydrateSession(updated[0].id, updated[0].messages);
      } else {
        void handleNewChat();
      }
    }
  };

  const handleTogglePinSession = (sessionId: string) => {
    const updated = sessionsRef.current.map((s) =>
      s.id === sessionId ? { ...s, isPinned: !s.isPinned } : s
    );
    persistSessions(updated);
  };

  const handleClearAllSessions = async () => {
    if (
      confirm("Apakah Anda yakin ingin menghapus seluruh riwayat obrolan?") &&
      (await deleteAllServerSessions())
    ) {
      persistSessions([]);
      await handleNewChat();
    }
  };

  // AppShell persists across routes, so query-only navigation must notify this page explicitly.
  useEffect(() => {
    const handleNavigation = (event: Event) => {
      const params = new URLSearchParams((event as CustomEvent<string>).detail);
      const sessionId = params.get("session");
      const symbol = params.get("symbol");
      if (sessionId) handleSelectSession(sessionId);
      else if (symbol) setSymbolParam(symbol);
      else if (params.has("newChat")) handleNewChat();
    };
    window.addEventListener("telaah:navigate", handleNavigation);
    return () => window.removeEventListener("telaah:navigate", handleNavigation);
  }, [sessions, activeSessionId]);

  const handleSelectExample = (prompt: string, mode: "quick" | "full" = "full") => {
    setPromptValue(prompt);
    setModeValue(mode);
    executeAnalysis(prompt, mode);
  };

  const handleSelectEmitenDirect = async (symbol: string) => {
    const clean = symbol.toUpperCase().trim();
    setIsSearchOpen(false);
    setModalSearchText("");
    setViewMode("terminal"); // Beralih langsung ke kanvas terminal emiten

    // 1. Cek local storage cache terlebih dahulu
    const cached = getReportFromCache(clean);
    if (cached) {
      setReport(cached);
      setCopilotMessages([]);
      setErrorMessage(null);
      setNeedsConfirmation(false);
      return;
    }

    // 2. Loading eksklusif di kanvas Workstation emiten (Copilot Chat tidak terganggu)
    setIsWorkstationLoading(true);
    setLoadingEmitenSymbol(clean);
    setErrorMessage(null);
    setNeedsConfirmation(false);
    setWorkstationLoadingStage(`Mengambil laporan keuangan, valuasi peer & broker flow ${clean}...`);

    try {
      const chatSessionId = await ensureChatSessionId();
      if (!chatSessionId) {
        throw new Error("Gagal membuat sesi obrolan. Silakan coba lagi.");
      }
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Analisis komprehensif emiten ${clean}`,
          mode: "full",
          confirmedSymbol: clean,
          sessionId: chatSessionId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal memuat telaah emiten.");
      }

      if (data.report) {
        setReport(data.report);
        saveReportToHistory(data.report);
        setSidebarHistory(getHistory());

        const epoch =
          typeof data.displayEpoch === "number"
            ? data.displayEpoch
            : undefined;
        const updatedSessions = sessionsRef.current.map((session) =>
          session.id === chatSessionId
            ? {
                ...session,
                ...(data.sessionReset ? { messages: [] } : {}),
                displayEpoch: epoch ?? session.displayEpoch,
              }
            : session
        );
        persistSessions(updatedSessions);
        if (
          data.sessionReset &&
          activeSessionIdRef.current === chatSessionId
        ) {
          setMessages([]);
        }
        // Reset copilot kanvas dengan sambutan awal khusus emiten ini
        const initialCopilotMsg: ChatMessage = {
          id: "b_cop_init_" + Date.now(),
          sender: "assistant",
          text: `Halo! Saya Research Copilot untuk **${data.report.symbol} (${data.report.companyName})**. Tanyakan apa saja seputar rasio keuangan, valuasi, atau arus broker emiten ini.`,
          timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
        };
        setCopilotMessages([initialCopilotMsg]);
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Terjadi kesalahan saat memuat data.");
    } finally {
      setIsWorkstationLoading(false);
      setWorkstationLoadingStage("");
      setLoadingEmitenSymbol("");
    }
  };

  // Main chat prompt submission handler (supports images & copy-paste)
  const handleChatSend = async (userText: string, mode: AnalysisMode = "quick", images?: string[]) => {
    const chatSessionId = await ensureChatSessionId();
    if (!chatSessionId) return;

    const commitChatMessages = (
      nextMessages: ChatMessage[],
      nextReport?: CompanyIntelligenceReport | null,
      displayEpoch?: number
    ) => {
      updateActiveSession(
        nextMessages,
        nextReport,
        chatSessionId,
        displayEpoch
      );
      if (activeSessionIdRef.current === chatSessionId) {
        setMessages(nextMessages);
      }
    };

    const timeStr = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    const userMsg: ChatMessage = {
      id: "u_" + Date.now(),
      sender: "user",
      text: userText || (images && images.length > 0 ? "Analisis gambar ini..." : ""),
      images,
      timestamp: timeStr,
    };

    const newMessages = [...messages, userMsg];
    commitChatMessages(newMessages, report);

    // 1. Check if user asked to open Kamus or Jargon Buster
    if (/kamus|istilah|jargon/i.test(userText)) {
      setIsJargonOpen(true);
      const botReply: ChatMessage = {
        id: "b_" + Date.now(),
        sender: "assistant",
        text: "Saya telah membuka **Kamus Pintar Saham (Jargon Buster)**. Anda dapat memeriksa penjelasan istilah pasar modal resmi IDX.",
        timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      };
      const finalMsgs = [...newMessages, botReply];
      commitChatMessages(finalMsgs, report);
      return;
    }

    // 2. Check if user asked to open Kalkulator Dividen
    if (/kalkulator|hitung dividen|passive income/i.test(userText)) {
      setIsDividendOpen(true);
      const botReply: ChatMessage = {
        id: "b_" + Date.now(),
        sender: "assistant",
        text: "Saya telah membuka **Kalkulator Dividen**. Anda dapat memproyeksikan yield dan estimasi dividen tunai per tahun.",
        timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      };
      const finalMsgs = [...newMessages, botReply];
      commitChatMessages(finalMsgs, report);
      return;
    }

    // 3. Check if user requested a Head-to-Head Comparison (Context-Aware)
    const compIntent = detectComparisonIntent(userText, report?.symbol);
    if (compIntent.isCompare && compIntent.symbolA && compIntent.symbolB) {
      const symA = compIntent.symbolA;
      const symB = compIntent.symbolB;
      setIsLoading(true);
      setLoadingStage(`Membandingkan data resmi ${symA} vs ${symB}...`);

      try {
        const compRes = await fetch("/api/compare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ symbolA: symA, symbolB: symB }),
        });
        const compData = await compRes.json();

        if (compData.success && compData.comparison) {
          const botReply: ChatMessage = {
            id: "b_" + Date.now(),
            sender: "assistant",
            text: `**Komparasi Finansial & Valuasi: ${symA} vs ${symB}**\n\n${compData.comparison.retailSummary}`,
            timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
            compareCard: compData.comparison,
          };
          const finalMsgs = [...newMessages, botReply];
          commitChatMessages(finalMsgs, report);
          setIsLoading(false);
          setLoadingStage("");
          return;
        }
      } catch (e) {}
    }

    // 3b. If user provided image(s), ALWAYS run executeAnalysis so Vision can inspect the image,
    // detect its ticker (e.g. ANII, BBCA) or extract the visual chart/table data, and synthesize with reasoning model!
    if (images && images.length > 0) {
      await executeAnalysis(userText, mode, undefined, newMessages, images, chatSessionId);
      return;
    }

    // 4. Check if user introduced a NEW stock ticker to switch focus
    const newTarget = detectNewTargetSymbol(userText, report?.symbol);
    const mentionsActiveStock = report?.symbol && userText.toUpperCase().includes(report.symbol);
    const isExplicitSwitch =
      newTarget &&
      (!report ||
       !mentionsActiveStock ||
       userText.trim().toUpperCase() === newTarget ||
       /(?:analisis|telaah|buka|bedah|ganti|pindah|fokus|pilih|cek emiten)\s+/i.test(userText));

    if (newTarget && isExplicitSwitch) {
      await executeAnalysis(userText, mode, newTarget, newMessages, images, chatSessionId);
      return;
    }

    // 5. If a report is already active and NO new stock was introduced, answer as contextual QA
    const activeReport =
      report && isReportCacheCompatible(report) ? report : null;
    if (report && !activeReport) {
      setReport(null);
    }

    if (activeReport) {
      setIsLoading(true);
      setLoadingStage(`Menjawab pertanyaan berbasis data ${activeReport.symbol}...`);

      try {
        const lastActiveReportIndex = (() => {
          for (let index = messages.length - 1; index >= 0; index -= 1) {
            if (messages[index].stockCard?.symbol === activeReport.symbol) {
              return index;
            }
          }
          return Math.max(0, messages.length - 6);
        })();
        const historyPayload = messages
          .slice(lastActiveReportIndex)
          .slice(-6)
          .map((m) => ({
            role: m.sender === "user" ? ("user" as const) : ("assistant" as const),
            text: m.text,
          }));

        const qaRes = await fetch("/api/qa", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: userText,
            report,
            history: historyPayload,
            images,
            sessionId: chatSessionId,
          }),
        });
        const qaData = await qaRes.json();

        if (!qaRes.ok) {
          throw new Error(qaData.error || "Gagal memproses pertanyaan.");
        }

        const botReply: ChatMessage = {
          id: "b_" + Date.now(),
          sender: "assistant",
          text: qaData.answer || `Data untuk ${activeReport.symbol} tercatat dengan baik. Silakan cek modul terminal jika perlu rincian lanjutan.`,
          timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
        };

        const turnMessages = selectReportTurn(
          newMessages,
          qaData.sessionReset === true
        );
        const finalMsgs = [...turnMessages, botReply];
        commitChatMessages(
          finalMsgs,
          activeReport,
          qaData.displayEpoch
        );
      } catch (err: any) {
        const botReply: ChatMessage = {
          id: "b_" + Date.now(),
          sender: "assistant",
          text: `Kendala: ${err.message || "Gagal memproses pertanyaan"}.`,
          timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
        };
        const finalMsgs = [...newMessages, botReply];
        commitChatMessages(finalMsgs, report);
      } finally {
        setIsLoading(false);
        setLoadingStage("");
      }
      return;
    }

    // Otherwise run full or quick analysis
    await executeAnalysis(userText, mode, undefined, newMessages, images, chatSessionId);
  };

  const updateActiveSession = (
    updatedMessages: ChatMessage[],
    newReport?: CompanyIntelligenceReport | null,
    sessionIdOverride?: string,
    displayEpochOverride?: number
  ) => {
    const currentId = sessionIdOverride ?? activeSessionIdRef.current;
    let currentList = [...sessionsRef.current];

    if (!currentId) return;

    if (!currentList.find((s) => s.id === currentId)) {
      currentList.unshift({
        id: currentId,
        title: updatedMessages[0]?.text.slice(0, 26) || "Obrolan Baru",
        date: new Date().toLocaleDateString("id-ID"),
        messages: updatedMessages,
        report: newReport || report,
        displayEpoch: displayEpochOverride ?? 0,
      });
    } else {
      currentList = currentList.map((s) => {
        if (s.id === currentId) {
          return {
            ...s,
            title: s.title === "Obrolan Baru" && updatedMessages[0] ? updatedMessages[0].text.slice(0, 26) : s.title,
            messages: updatedMessages,
            report: newReport !== undefined ? newReport : s.report,
            displayEpoch: displayEpochOverride ?? s.displayEpoch,
          };
        }
        return s;
      });
    }

    persistSessions(currentList);
    const updatedSession = currentList.find(
      (session) => session.id === currentId
    );
    if (updatedSession) {
      void saveSessionDisplay(
        currentId,
        toDisplayMessages(updatedSession.messages),
        { expectedEpoch: updatedSession.displayEpoch }
      ).then((saved) => {
        if (!saved) {
          void hydrateSession(currentId, updatedSession.messages);
        }
      });
    }

    if (
      typeof window !== "undefined" &&
      currentId &&
      activeSessionIdRef.current === currentId
    ) {
      const url = new URL(window.location.href);
      if (url.searchParams.get("session") !== currentId) {
        url.searchParams.set("session", currentId);
        url.searchParams.delete("newChat");
        window.history.replaceState(null, "", url.toString());
      }
    }
  };

  const executeAnalysis = async (
    prompt: string,
    mode: AnalysisMode,
    confirmedSymbol?: string,
    existingMessages?: ChatMessage[],
    images?: string[],
    sessionId?: string
  ) => {
    const analysisSessionId =
      sessionId ?? (await ensureChatSessionId());
    if (!analysisSessionId) return;

    const commitMessages = (
      nextMessages: ChatMessage[],
      nextReport?: CompanyIntelligenceReport | null,
      displayEpoch?: number
    ) => {
      updateActiveSession(
        nextMessages,
        nextReport,
        analysisSessionId,
        displayEpoch
      );
      if (activeSessionIdRef.current === analysisSessionId) {
        setMessages(nextMessages);
      }
    };

    setIsLoading(true);
    setErrorMessage(null);
    setNeedsConfirmation(false);

    // If caller didn't pass existingMessages (e.g. from search modal or quick chips), add user message
    let baseMessages = existingMessages;
    if (!baseMessages) {
      const timeStr = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
      const userMsg: ChatMessage = {
        id: "u_" + Date.now(),
        sender: "user",
        text: prompt,
        images,
        timestamp: timeStr,
      };
      baseMessages = [...messages, userMsg];
      commitMessages(baseMessages, report);
    }

    setLoadingStage(images && images.length > 0 ? "Membaca data visual & memverifikasi berita..." : "Menganalisis intensi & mengekstrak data emiten...");

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          mode,
          confirmedSymbol,
          images,
          sessionId: analysisSessionId,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Gagal melakukan telaah emiten.");
      }

      // If backend returned a conversational reply (e.g. general question or image discussion without ticker)
      if (data.conversationalReply) {
        const timeStr = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
        const botReply: ChatMessage = {
          id: "b_" + Date.now(),
          sender: "assistant",
          text: data.conversationalReply,
          timestamp: timeStr,
        };
        const finalMsgs = [...baseMessages, botReply];
        commitMessages(finalMsgs, report);
        return;
      }

      if (data.assistantMessage) {
        const timeStr = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
        const botReply: ChatMessage = {
          id: "b_" + Date.now(),
          sender: "assistant",
          text: data.assistantMessage,
          timestamp: timeStr,
        };
        const finalMsgs = [...baseMessages, botReply];
        commitMessages(finalMsgs, report);
        return;
      }

      if (data.needsConfirmation) {
        setNeedsConfirmation(true);
        setCandidateSymbol(data.candidateSymbol || "");
        setPendingPrompt(prompt);
        setPendingMode(mode);
        const botReply: ChatMessage = {
          id: "b_" + Date.now(),
          sender: "assistant",
          text: data.message || "Mohon sebutkan kode saham IDX 4 huruf (misal: BBCA, TLKM) untuk membedah data resmi bursa.",
          timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
        };
        const finalMsgs = [...baseMessages, botReply];
        commitMessages(finalMsgs, report);
        setIsLoading(false);
        return;
      }

      if (data.report) {
        const rep: CompanyIntelligenceReport = data.report;
        if (activeSessionIdRef.current === analysisSessionId) {
          setReport(rep);
        }
        saveReportToHistory(rep);

        // Build friendly retail text & rich card
        const timeStr = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
        const multiples = extractValuationMultiples(rep.valuation);
        const peVal = multiples.pe ?? rep.peerLens?.peers?.find((p) => p.isTarget)?.pe;
        const pbVal = multiples.pb ?? rep.peerLens?.peers?.find((p) => p.isTarget)?.pb;
        const peStr = peVal ? `${peVal.toFixed(1)}x` : "-";
        const pbStr = pbVal ? `${pbVal.toFixed(2)}x` : "-";

        const trendText = rep.technical?.trendAssessment || "";
        const isBullish = trendText.toLowerCase().includes("bullish") || (rep.flowLens?.foreignFlow?.cumulative5d ?? 0) > 0;
        const verdict: "bullish" | "neutral" = isBullish ? "bullish" : "neutral";
        const verdictText = isBullish ? "AKUMULASI / POSITIF" : "NETRAL / WAIT & SEE";

        const botMsgText = `**${rep.symbol} — ${rep.companyName}**\n\n${rep.directAnswer}\n\n` +
          `• **Valuasi**: PER ${peStr} | PBV ${pbStr}\n` +
          `• **Kondisi Finansial**: ${rep.financials?.solvencyHealth?.description || "Kondisi keuangan terpantau stabil."}\n` +
          `• **Arus Broker**: ${rep.flowLens?.foreignFlow?.recentTrend || "Flow normal"}`;

        const botReply: ChatMessage = {
          id: "b_" + Date.now(),
          sender: "assistant",
          text: botMsgText,
          timestamp: timeStr,
          stockCard: {
            symbol: rep.symbol,
            companyName: rep.companyName,
            sector: rep.overview?.sector,
            price: rep.technical?.lastPrice,
            changePct: rep.technical?.dailyReturnPct,
            verdict,
            verdictText,
            highlights: [
              {
                title: "Fundamental & Laba",
                desc: rep.financials?.solvencyHealth?.description || "Data keuangan tercatat sesuai laporan berkala.",
                icon: "check",
              },
              {
                title: "Arus Asing",
                desc: rep.flowLens?.foreignFlow?.recentTrend || "Netral",
                icon: "info",
              },
              {
                title: "Teknikal & RSI",
                desc: `${rep.technical?.trendAssessment || "Netral"} (RSI: ${rep.technical?.rsi14?.toFixed(0) || "50"})`,
                icon: "alert",
              },
            ],
            retailTakeaway: rep.directAnswer,
            report: rep,
          },
        };

        const turnMessages = selectReportTurn(
          baseMessages,
          data.sessionReset === true
        );
        const finalMsgs = [...turnMessages, botReply];
        commitMessages(finalMsgs, rep, data.displayEpoch);
      }
    } catch (err: any) {
      if (activeSessionIdRef.current === analysisSessionId) {
        setErrorMessage(err.message || "Terjadi kesalahan saat memproses data.");
      }
      const botReply: ChatMessage = {
        id: "b_" + Date.now(),
        sender: "assistant",
        text: `Kendala: ${err.message || "Terjadi kesalahan saat memproses data."}`,
        timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      };
      const finalMsgs = [...baseMessages, botReply];
      commitMessages(finalMsgs, report);
    } finally {
      setIsLoading(false);
      setLoadingStage("");
    }
  };

  const handleRestoreReport = (cachedReport: CompanyIntelligenceReport) => {
    setReport(cachedReport);
    setErrorMessage(null);
    setNeedsConfirmation(false);
  };

  const handleConfirmSymbol = (sym: string) => {
    if (!sym || !/^[A-Z]{4}$/.test(sym.toUpperCase())) {
      setErrorMessage("Kode saham harus 4 huruf kapital (misal: BBCA, TLKM).");
      return;
    }
    executeAnalysis(pendingPrompt, pendingMode, sym.toUpperCase());
  };

  const handleOpenEvidenceWithId = (evidenceId: string) => {
    setSelectedEvidenceId(evidenceId);
    setIsEvidenceOpen(true);
  };

  const isCommodity = report?.commodityLens?.isCommodityIssuer;

  const activeDividendInfo = report ? extractDividendInfo(report) : null;

  return (
    <div className="flex flex-col min-w-0 h-[100dvh] overflow-hidden bg-[#f7f7f8] dark:bg-[#121214] text-zinc-900 dark:text-zinc-100 transition-colors">
        {/* Top Minimal Navigation Bar */}
        <Header
          marketIndices={marketIndices}
          marketAsOfDate={marketAsOfDate}
          onOpenJargon={() => setIsJargonOpen(true)}
          onOpenDividend={
            report && activeDividendInfo && !activeDividendInfo.hasDividend
              ? undefined
              : () => setIsDividendOpen(true)
          }
          onFocusSearch={() => {
            setIsSearchOpen(true);
            setTimeout(() => modalSearchInputRef.current?.focus(), 50);
          }}
        />

        {/* Dynamic Center Stage */}
        <div className="flex-1 min-h-0 relative overflow-hidden flex flex-col">
          {viewMode === "chat" ? (
            /* =========================================================================
                CHATGPT-STYLE CENTER CONVERSATION STAGE (max-w-5xl)
                ========================================================================= */
            <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-black relative">
              {/* Conversation Feed */}
              <div className="flex-1 min-h-0 overflow-hidden px-4 py-6">
                <div className="max-w-5xl mx-auto w-full h-full flex flex-col min-h-0">
                  <ChatFeed
                    messages={messages}
                    isLoading={isLoading || isWorkstationLoading}
                    loadingStage={loadingStage || workstationLoadingStage}
                    onSelectPrompt={(p) => handleChatSend(p, "quick")}
                    onOpenDeepDive={(rep) => {
                      setReport(rep);
                      setViewMode("terminal");
                    }}
                    onOpenSymbolTerminal={(sym) => {
                      handleSelectEmitenDirect(sym);
                    }}
                    onOpenShareCard={(rep) => {
                      setReport(rep);
                      setIsShareCardOpen(true);
                    }}
                    onOpenTradingPlan={(rep) => {
                      setReport(rep);
                      setIsTradingPlanOpen(true);
                    }}
                    onOpenDividendCalc={(rep) => {
                      setReport(rep);
                      if (extractDividendInfo(rep).hasDividend) {
                        setIsDividendOpen(true);
                      }
                    }}
                  />
                </div>
              </div>

              {/* Quick Contextual Prompts Strip when report exists */}
              {report && (
                <div className="border-t border-slate-200 dark:border-white/10 bg-white dark:bg-black/90 py-2 shrink-0">
                  <div className="max-w-5xl mx-auto px-4 flex items-center gap-2 overflow-x-auto text-[11px] font-mono no-scrollbar">
                    <span className="text-slate-500 text-[10px] uppercase font-bold shrink-0">{t("quick.title", "Tanya Cepat:")}</span>
                    <button
                      onClick={() => handleChatSend(`Berapa dividen yield dan perkiraan dividen tunai ${report.symbol}?`, "quick")}
                      className="px-2.5 py-1 rounded bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-zinc-950 hover:border-zinc-500/40 shrink-0 transition"
                    >
                      {t("quick.dividend", "Dividen Yield")}
                    </button>
                    <button
                      onClick={() => handleChatSend(`Analisis broker summary dan akumulasi asing 5 hari ${report.symbol}`, "quick")}
                      className="px-2.5 py-1 rounded bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-zinc-950 hover:border-zinc-500/40 shrink-0 transition"
                    >
                      {t("quick.broker", "Broker Flow 5H")}
                    </button>
                    <button
                      onClick={() => handleChatSend(`Apa risiko utama dan catatan kritis untuk ${report.symbol}?`, "quick")}
                      className="px-2.5 py-1 rounded bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-zinc-950 hover:border-zinc-500/40 shrink-0 transition"
                    >
                      {t("quick.risk", "Risiko Utama")}
                    </button>
                    <button
                      onClick={() => setViewMode("terminal")}
                      className="px-2.5 py-1 rounded bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-zinc-950 dark:hover:text-white hover:border-zinc-500/40 shrink-0 transition"
                    >
                      {t("quick.openModule", "Lihat Modul Lengkap ↗")}
                    </button>
                  </div>
                </div>
              )}

              {/* Centered Floating Prompt Input Bar */}
              <div className="p-4 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-black shrink-0">
                <div className="max-w-5xl mx-auto w-full">
                  <ChatInput
                    onSend={handleChatSend}
                    isLoading={isLoading || isWorkstationLoading}
                    initialValue=""
                  />
                </div>
              </div>
            </div>
          ) : (
            /* =========================================================================
                FULL TERMINAL WORKSTATION VIEW (Canvas & All Modul Lengkap)
                ========================================================================= */
            <main id="main-content" className="flex-1 flex flex-col lg:flex-row min-w-0 min-h-0 overflow-hidden relative">
          {/* =========================================================================
              LEFT STAGE: FINANCIAL WORKSTATION & ANALYTICS
              ========================================================================= */}
          <div
            className={`flex-1 min-w-0 h-full overflow-y-auto px-3 sm:px-5 py-3.5 space-y-3 transition-all duration-200`}
          >
          {/* Watchlist & Search History Ribbon */}
          <HistoryWatchlistBar
            currentSymbol={report?.symbol}
            onRestoreReport={handleRestoreReport}
            onSelectSymbolPrompt={(sym) => handleSelectEmitenDirect(sym)}
          />

          {/* Quick Emiten Shortcuts Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs">
            <span className="text-slate-400 shrink-0 font-mono text-[10px] uppercase tracking-wider">
              Quick:
            </span>
            <button
              onClick={() => handleSelectEmitenDirect("BBCA")}
              className="px-2 py-0.5 rounded bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 transition shrink-0 font-mono text-[11px]"
            >
              BBCA • Cluster Direksi
            </button>
            <button
              onClick={() => handleSelectEmitenDirect("ADRO")}
              className="px-2 py-0.5 rounded bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 transition shrink-0 font-mono text-[11px]"
            >
              ADRO • Batu Bara
            </button>
            <button
              onClick={() => handleSelectEmitenDirect("ANTM")}
              className="px-2 py-0.5 rounded bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 transition shrink-0 font-mono text-[11px]"
            >
              ANTM • Nikel & Emas
            </button>
            <button
              onClick={() => handleSelectEmitenDirect("BBRI")}
              className="px-2 py-0.5 rounded bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 transition shrink-0 font-mono text-[11px]"
            >
              BBRI • Foreign Flow
            </button>
            <button
              onClick={() => handleSelectEmitenDirect("TLKM")}
              className="px-2 py-0.5 rounded bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 transition shrink-0 font-mono text-[11px]"
            >
              TLKM • Telko
            </button>
          </div>

      {/* Error Callout */}
          {errorMessage && (
            <div className="p-3 rounded bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <strong className="font-semibold block mb-0.5">Kendala Analisis:</strong>
                <p>{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Ambiguous Ticker Confirmation */}
          {needsConfirmation && (
            <div className="p-3.5 rounded bg-zinc-500/10 border border-zinc-500/20 text-slate-800 dark:text-slate-200 space-y-2 text-xs">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-zinc-500" />
                <h3 className="font-bold text-slate-900 dark:text-white">Konfirmasi Kode Emiten IDX</h3>
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                Sistem mendeteksi kemungkinan emiten{" "}
                <strong className="text-amber-600 dark:text-zinc-400 font-mono">
                  {candidateSymbol || "tidak terdeteksi jelas"}
                </strong>
                . Mohon konfirmasi kode 4 huruf:
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  defaultValue={candidateSymbol}
                  placeholder="BBCA"
                  maxLength={4}
                  id="confirmedSymbolInput"
                  className="w-24 px-2 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white font-mono text-center tracking-wider text-xs focus:outline-none"
                />
                <button
                  onClick={() => {
                    const input = document.getElementById("confirmedSymbolInput") as HTMLInputElement;
                    handleConfirmSymbol(input.value.trim());
                  }}
                  className="px-3 py-1 bg-zinc-500 hover:bg-zinc-400 text-slate-950 font-semibold text-xs rounded transition"
                >
                  Lanjutkan Telaah
                </button>
              </div>
            </div>
          )}

          {/* Emiten Workstation Exclusive Loading Banner */}
          {isWorkstationLoading && (
            <div className="p-4 rounded-xl border border-zinc-500/30 bg-zinc-500/10 backdrop-blur-md text-xs space-y-3 animate-pulse">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-5 h-5 border-2 border-zinc-500 border-t-transparent rounded-full animate-spin shrink-0" />
                  <span className="font-mono font-bold text-zinc-200 text-sm">
                    MEMUAT KANVAS EMITEN: {loadingEmitenSymbol}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-zinc-300 bg-zinc-500/15 px-2 py-0.5 rounded">
                  Open Data Engine
                </span>
              </div>
              <p className="text-slate-300 text-xs pl-7.5">
                {workstationLoadingStage || "Menghubungkan data resmi bursa..."}
              </p>
            </div>
          )}

          {/* Active Emiten Intelligence Canvas */}
          {report ? (
            <div className="space-y-3">
              {/* Institutional Emiten Strip */}
              <ReportHeader
                report={report}
                onOpenEvidence={() => {
                  setSelectedEvidenceId(null);
                  setIsEvidenceOpen(true);
                }}
                onToggleCopilot={() => setIsCopilotOpen((prev) => !prev)}
                onShare={() => setIsShareCardOpen(true)}
                onOpenTradingPlan={() => setIsTradingPlanOpen(true)}
              />

              {/* Workstation Tab Bar */}
              <div className="bg-white dark:bg-[#18181b] border border-zinc-200 dark:border-white/10 px-2 rounded-md flex items-center justify-between gap-1 overflow-x-auto text-xs">
                <div className="flex items-center gap-1 flex-1 min-w-max">
                  <button
                    onClick={() => setActiveTab("overview")}
                    type="button"
                    className={`flex items-center gap-1.5 px-3 py-2 border-b-2 transition text-zinc-950 dark:text-white ${
                      activeTab === "overview" ? "border-zinc-950 dark:border-white font-bold" : "border-transparent font-medium"
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-zinc-950 dark:text-white" />
                    <span>{t("tab.overview", "Ringkasan Cepat")}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab("financials")}
                    type="button"
                    className={`flex items-center gap-1.5 px-3 py-2 border-b-2 transition text-zinc-950 dark:text-white ${
                      activeTab === "financials" ? "border-zinc-950 dark:border-white font-bold" : "border-transparent font-medium"
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-zinc-950 dark:text-white" />
                    <span>{t("tab.financials", "Fundamental & Laba")}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab("flow")}
                    type="button"
                    className={`flex items-center gap-1.5 px-3 py-2 border-b-2 transition text-zinc-950 dark:text-white ${
                      activeTab === "flow" ? "border-zinc-950 dark:border-white font-bold" : "border-transparent font-medium"
                    }`}
                  >
                    <Radar className="w-3.5 h-3.5 text-zinc-950 dark:text-white" />
                    <span>{t("tab.flow", "Bandar & Whale Flow")}</span>
                    {report.insiderRadar?.clusterBuyDetected && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    )}
                  </button>

                  <button
                    onClick={() => setActiveTab("technical")}
                    type="button"
                    className={`flex items-center gap-1.5 px-3 py-2 border-b-2 transition text-zinc-950 dark:text-white ${
                      activeTab === "technical" ? "border-zinc-950 dark:border-white font-bold" : "border-transparent font-medium"
                    }`}
                  >
                    <CandleIcon className="w-3.5 h-3.5 text-zinc-950 dark:text-white" />
                    <span>{t("tab.technical", "Teknikal & Chart")}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab("peers")}
                    type="button"
                    className={`flex items-center gap-1.5 px-3 py-2 border-b-2 transition text-zinc-950 dark:text-white ${
                      activeTab === "peers" ? "border-zinc-950 dark:border-white font-bold" : "border-transparent font-medium"
                    }`}
                  >
                    <Scale className="w-3.5 h-3.5 text-zinc-950 dark:text-white" />
                    <span>{t("tab.peers", "Rekan Sektor")}</span>
                  </button>

                  {report.claims && report.claims.length > 0 && (
                    <button
                      onClick={() => setActiveTab("claims")}
                      type="button"
                      className={`flex items-center gap-1.5 px-3 py-2 border-b-2 transition text-zinc-950 dark:text-white ${
                        activeTab === "claims" ? "border-zinc-950 dark:border-white font-bold" : "border-transparent font-medium"
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-zinc-950 dark:text-white" />
                      <span>Validasi Klaim ({report.claims.length})</span>
                    </button>
                  )}

                  {isCommodity && (
                    <button
                      onClick={() => setActiveTab("commodity")}
                      type="button"
                      className={`flex items-center gap-1.5 px-3 py-2 border-b-2 transition text-zinc-950 dark:text-white ${
                        activeTab === "commodity" ? "border-zinc-950 dark:border-white font-bold" : "border-transparent font-medium"
                      }`}
                    >
                      <Pickaxe className="w-3.5 h-3.5 text-zinc-950 dark:text-white" />
                      <span>Commodity Lens</span>
                    </button>
                  )}

                  <button
                    onClick={() => setActiveTab("all")}
                    type="button"
                    className={`flex items-center gap-1.5 px-3 py-2 border-b-2 transition text-zinc-950 dark:text-white ${
                      activeTab === "all" ? "border-zinc-950 dark:border-white font-bold" : "border-transparent font-medium"
                    }`}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-zinc-950 dark:text-white" />
                    <span>{t("tab.all", "Semua Modul")}</span>
                  </button>
                </div>
              </div>

              {/* Tab Content: Executive Summary (Default Ringkas & Simpel) */}
              {activeTab === "overview" && (
                <div className="space-y-4">
                  <ExecutiveSummary
                    report={report}
                    onOpenTradingPlan={() => setIsTradingPlanOpen(true)}
                    onOpenDividendCalc={() => setIsDividendOpen(true)}
                    onNavigateTab={(tabKey) => {
                      if (tabKey === "financials") setActiveTab("financials");
                      else if (tabKey === "flow") setActiveTab("flow");
                      else if (tabKey === "peers") setActiveTab("peers");
                      else if (tabKey === "technical") setActiveTab("technical");
                    }}
                  />
                </div>
              )}

              {/* Tab Content: Financials */}
              {(activeTab === "financials" || activeTab === "all") && (
                <div className="space-y-4">
                  <FinancialModule financials={report.financials} />
                </div>
              )}

              {/* Tab Content: Flow & Bandarmology */}
              {(activeTab === "flow" || activeTab === "all") && (
                <div className="space-y-4">
                  <FlowLensModule flowLens={report.flowLens} />
                  <InsiderWhaleRadar insiderRadar={report.insiderRadar} symbol={report.symbol} />
                </div>
              )}

              {/* Tab Content: Technical */}
              {(activeTab === "technical" || activeTab === "all") && (
                <div className="space-y-4">
                  <TechnicalModule technical={report.technical} symbol={report.symbol} companyName={report.companyName} />
                </div>
              )}

              {/* Tab Content: Peers & Events */}
              {(activeTab === "peers" || activeTab === "all") && (
                <div className="space-y-4">
                  <PeerLensModule peerLens={report.peerLens} valuation={report.valuation} symbol={report.symbol} />
                  <DcfModule dcf={report.dcf} />
                  <EventsModule events={report.events} openQuestions={report.openQuestions} limitations={report.limitations} />
                </div>
              )}

              {/* Tab Content: Claims */}
              {(activeTab === "claims" || activeTab === "all") && report.claims && (
                <div className="space-y-4">
                  <ClaimCards claims={report.claims} onSelectEvidence={handleOpenEvidenceWithId} />
                </div>
              )}

              {/* Tab Content: Commodity Lens */}
              {(activeTab === "commodity" || activeTab === "all") && isCommodity && (
                <div className="space-y-4">
                  <CommodityLensModule
                    commodityLens={report.commodityLens!}
                    symbol={report.symbol}
                    companyName={report.companyName}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="p-8 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-3">
              <Terminal className="w-8 h-8 text-slate-400 mx-auto" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Terminal Saham Siap Digunakan
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                  Ketik kode emiten atau ajukan pertanyaan di search bar di atas untuk memulai riset.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* =========================================================================
            RIGHT DOCK: DOCKED AI RESEARCH COPILOT (Collapsible ⌘J)
            ========================================================================= */}
        {isCopilotOpen && (
          <>
            {/* Mobile Backdrop Overlay */}
            <div
              onClick={() => setIsCopilotOpen(false)}
              className="lg:hidden fixed inset-0 bg-black/50 backdrop-blur-xs z-30"
            />
            <aside className="fixed lg:static inset-y-0 right-0 z-40 w-[90vw] sm:w-[400px] lg:w-[360px] xl:w-[28vw] min-w-[320px] shrink-0 border-l border-slate-200 dark:border-white/10 bg-white dark:bg-black flex flex-col h-full shadow-xl lg:shadow-none">
            {/* Copilot Header */}
            <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 bg-white dark:bg-black">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-zinc-800 dark:text-zinc-200" />
                <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                  RESEARCH COPILOT
                </span>
                {report && (
                  <span className="px-1.5 py-0.2 rounded bg-zinc-100 dark:bg-zinc-500/10 text-[10px] font-mono font-bold text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-500/30">
                    {report.symbol}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleNewChat}
                  title="Obrolan Baru"
                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsCopilotOpen(false)}
                  title="Tutup Copilot (⌘J)"
                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 transition"
                >
                  <PanelRightClose className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Chat Feed */}
            <div className="flex-1 overflow-hidden flex flex-col min-h-0">
              <ChatFeed
                messages={copilotMessages.length > 0 ? copilotMessages : [
                  {
                    id: "b_cop_fallback",
                    sender: "assistant",
                    text: `Silakan tanyakan detail lanjutan seputar data fundamental, arus broker, atau valuasi **${report?.symbol || "emiten ini"}**.`,
                    timestamp: "",
                  }
                ]}
                isLoading={isCopilotLoading}
                loadingStage={copilotLoadingStage}
                onSelectPrompt={(p) => handleCopilotSend(p)}
                onOpenDeepDive={() => {}}
                onOpenSymbolTerminal={(sym) => {
                  handleSelectEmitenDirect(sym);
                }}
                onOpenShareCard={(rep) => {
                  setReport(rep);
                  setIsShareCardOpen(true);
                }}
                onOpenTradingPlan={(rep) => {
                  setReport(rep);
                  setIsTradingPlanOpen(true);
                }}
                onOpenDividendCalc={(rep) => {
                  setReport(rep);
                  if (extractDividendInfo(rep).hasDividend) {
                    setIsDividendOpen(true);
                  }
                }}
              />
            </div>

            {/* Quick Contextual Prompts Strip */}
            {report && (
              <div className="px-3 py-1.5 border-t border-white/10 bg-black/70 flex items-center gap-1.5 overflow-x-auto text-[10px] font-mono no-scrollbar">
                <button
                  onClick={() => handleCopilotSend(`Berapa dividen yield dan perkiraan dividen tunai ${report.symbol}?`)}
                  className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300 hover:text-zinc-950 hover:border-zinc-500/40 shrink-0 transition"
                >
                  Dividen Yield
                </button>
                <button
                  onClick={() => handleCopilotSend(`Analisis broker summary dan akumulasi asing 5 hari ${report.symbol}`)}
                  className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300 hover:text-zinc-950 hover:border-zinc-500/40 shrink-0 transition"
                >
                  Broker Flow 5H
                </button>
                <button
                  onClick={() => handleCopilotSend(`Apa risiko utama dan catatan kritis untuk ${report.symbol}?`)}
                  className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300 hover:text-zinc-950 hover:border-zinc-500/40 shrink-0 transition"
                >
                  Risiko Utama
                </button>
              </div>
            )}

            {/* Sticky Bottom Chat Input */}
            <ChatInput
              onSend={handleCopilotSend}
              isLoading={isCopilotLoading}
              initialValue=""
            />
          </aside>
          </>
        )}
      </main>
        )}
        </div>

      {/* Drawers and Modals */}
      {report && (
        <>
          <EvidenceDrawer
            isOpen={isEvidenceOpen}
            onClose={() => {
              setIsEvidenceOpen(false);
              setSelectedEvidenceId(null);
            }}
            evidenceRecords={report.evidenceRecords}
            toolCallTrace={report.toolCallTrace}
            selectedEvidenceId={selectedEvidenceId}
            documents={report.documents}
            grounding={report.grounding}
          />

          <ShareModal
            isOpen={isShareOpen}
            onClose={() => setIsShareOpen(false)}
            report={report}
          />
        </>
      )}

      {/* Jargon Buster / Kamus Pintar Ritel Modal */}
      <JargonBusterModal
        isOpen={isJargonOpen}
        onClose={() => setIsJargonOpen(false)}
      />

      {/* Dividend & Passive Income Calculator Modal */}
      <DividendCalculatorModal
        isOpen={isDividendOpen}
        onClose={() => setIsDividendOpen(false)}
        defaultSymbol={report?.symbol || "BBRI"}
        defaultPrice={report?.technical?.lastPrice}
        defaultYieldPct={activeDividendInfo?.yieldPct ?? undefined}
        defaultDividendPerShare={activeDividendInfo?.dividendPerShare ?? undefined}
      />

      {/* Shareable Alpha Card (Image Generator for WA/IG) */}
      {report && (
        <ShareAlphaCardModal
          isOpen={isShareCardOpen}
          onClose={() => setIsShareCardOpen(false)}
          report={report}
        />
      )}

      {/* Multi-Horizon Trading & Investment Plan Modal */}
      {report && (
        <TradingPlanModal
          isOpen={isTradingPlanOpen}
          onClose={() => setIsTradingPlanOpen(false)}
          tradingPlan={report.tradingPlan}
          symbol={report.symbol}
          currentPrice={report.technical?.lastPrice || 0}
        />
      )}
    
      {/* Quick Search Dialog Modal (⌘K) */}
      {isSearchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/60 backdrop-blur-xs">
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white dark:bg-[#0b0b0c] border border-slate-200 dark:border-white/10 rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center px-3.5 border-b border-slate-100 dark:border-white/10">
              <Search className="w-4 h-4 text-slate-400 shrink-0 mr-2.5" />
              <input
                ref={modalSearchInputRef}
                type="text"
                value={modalSearchText}
                onChange={(e) => setModalSearchText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && modalSearchText.trim()) {
                    const searchResults = searchEmiten(modalSearchText.trim(), 1);
                    if (searchResults.length > 0) {
                      handleSelectEmitenDirect(searchResults[0].symbol);
                    } else {
                      setIsSearchOpen(false);
                      handleSelectEmitenDirect(modalSearchText.trim());
                    }
                  }
                }}
                placeholder="Cari kode emiten (misal: BBCA) atau nama perusahaan (misal: Adaro, BCA)..."
                className="w-full py-3 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none font-sans"
              />
              <kbd
                onClick={() => setIsSearchOpen(false)}
                className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/5 text-slate-500 cursor-pointer hover:bg-slate-200 dark:hover:bg-white/10"
              >
                ESC
              </kbd>
            </div>

            {/* Live Search Results or Quick Suggestions */}
            <div className="p-3 space-y-1.5 text-xs max-h-80 overflow-y-auto">
              {modalSearchText.trim() ? (
                <>
                  <span className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                    Hasil Pencarian Emiten ({searchEmiten(modalSearchText.trim(), 8).length}):
                  </span>
                  {searchEmiten(modalSearchText.trim(), 8).length > 0 ? (
                    <div className="space-y-1">
                      {searchEmiten(modalSearchText.trim(), 8).map((item) => (
                        <button
                          key={item.symbol}
                          type="button"
                          onClick={() => handleSelectEmitenDirect(item.symbol)}
                          className="w-full flex items-center justify-between p-2 rounded hover:bg-slate-100 dark:hover:bg-white/10 text-left transition group border border-transparent hover:border-slate-200 dark:hover:border-white/10"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <CompanyLogo symbol={item.symbol} companyName={item.name} size="sm" />
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-slate-900 dark:text-slate-100 block group-hover:text-zinc-950 transition-colors">
                                {item.symbol}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate block max-w-[340px]">
                                {item.name}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 text-slate-400 group-hover:text-zinc-950 transition-colors">
                            <span className="text-[10px] font-mono">Buka Analisis</span>
                            <span className="text-[10px] font-mono">↵</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="py-6 text-center text-slate-400 space-y-2">
                      <p>Tidak ditemukan emiten dengan kata kunci "{modalSearchText}".</p>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSearchOpen(false);
                          handleSelectEmitenDirect(modalSearchText.trim());
                        }}
                        className="px-3 py-1.5 rounded bg-zinc-500/15 text-zinc-200 border border-zinc-500/30 text-xs hover:bg-zinc-500/20 transition"
                      >
                        Tetap analisis kode "{modalSearchText.toUpperCase()}"
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <span className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                    Emiten Populer:
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { sym: "BBCA", name: "Bank Central Asia" },
                      { sym: "BBRI", name: "Bank Rakyat Indonesia" },
                      { sym: "TLKM", name: "Telkom Indonesia" },
                      { sym: "ADRO", name: "Alamtri Resources Indonesia" },
                      { sym: "ANTM", name: "Aneka Tambang" },
                      { sym: "ASII", name: "Astra International" },
                    ].map((item) => (
                      <button
                        key={item.sym}
                        type="button"
                        onClick={() => handleSelectEmitenDirect(item.sym)}
                        className="flex items-center justify-between p-2 rounded hover:bg-slate-100 dark:hover:bg-white/10 text-left transition group border border-transparent hover:border-slate-200 dark:hover:border-white/10"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CompanyLogo symbol={item.sym} companyName={item.name} size="sm" />
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-slate-900 dark:text-slate-100 block group-hover:text-zinc-950 transition-colors">
                              {item.sym}
                            </span>
                            <span className="text-[10px] text-slate-500 truncate block max-w-[130px]">
                              {item.name}
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 group-hover:text-zinc-950">↵</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

          
    </div>
  );
}