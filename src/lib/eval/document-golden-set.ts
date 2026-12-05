import type { DocumentEvalQuestion } from "./document-types";

/**
 * Document retrieval questions. Expectations are contracts over symbol, kind,
 * and section rather than hardcoded document ids, so the set survives new
 * filings and index rebuilds.
 */
export const DOCUMENT_GOLDEN_SET: DocumentEvalQuestion[] = [
  {
    id: "doc-risk-bbca",
    category: "risk",
    prompt: "Apa risiko utama yang disebut manajemen di filing terbaru BBCA?",
    symbol: "BBCA",
    expectation: {
      symbol: "BBCA",
      kinds: ["filing"],
      sectionContainsAny: ["risiko"],
    },
  },
  {
    id: "doc-margin-bbca",
    category: "performance",
    prompt: "Kenapa margin bisa turun menurut pembahasan manajemen BBCA?",
    symbol: "BBCA",
    expectation: {
      symbol: "BBCA",
      kinds: ["filing"],
      sectionContainsAny: ["analisis", "kinerja", "margin"],
    },
  },
  {
    id: "doc-governance-bbca",
    category: "governance",
    prompt: "Bagaimana tata kelola perusahaan BBCA?",
    symbol: "BBCA",
    expectation: {
      symbol: "BBCA",
      kinds: ["filing"],
      sectionContainsAny: ["tata kelola", "gcg"],
    },
  },
  {
    id: "doc-equity-bbca",
    category: "equity",
    prompt: "Apa perubahan ekuitas BBCA?",
    symbol: "BBCA",
    expectation: {
      symbol: "BBCA",
      kinds: ["filing"],
      sectionContainsAny: ["ekuitas"],
    },
  },
  {
    id: "doc-cashflow-bbca",
    category: "cash_flow",
    prompt: "Bagaimana arus kas operasi BBCA?",
    symbol: "BBCA",
    expectation: {
      symbol: "BBCA",
      kinds: ["filing"],
      sectionContainsAny: ["arus kas"],
    },
  },
  {
    id: "doc-segment-bbca",
    category: "segment",
    prompt: "Bagaimana kinerja segmen usaha BBCA?",
    symbol: "BBCA",
    expectation: {
      symbol: "BBCA",
      kinds: ["filing"],
      sectionContainsAny: ["segmen"],
    },
  },
  {
    id: "doc-dividend-bbca",
    category: "corporate_action",
    prompt: "Apa rencana dividen BBCA?",
    symbol: "BBCA",
    expectation: {
      symbol: "BBCA",
      kinds: ["filing"],
      sectionContainsAny: ["dividen"],
    },
  },
  {
    id: "doc-strategy-tlkm",
    category: "strategy",
    prompt: "Apa strategi dan prospek TLKM?",
    symbol: "TLKM",
    expectation: {
      symbol: "TLKM",
      kinds: ["filing"],
      sectionContainsAny: ["strategi", "prospek"],
    },
  },
  {
    id: "doc-news-bumi",
    category: "news",
    prompt: "Ringkas berita terbaru BUMI.",
    symbol: "BUMI",
    expectation: {
      symbol: "BUMI",
      kinds: ["news"],
      sectionContainsAny: ["berita"],
    },
  },
  {
    id: "doc-risk-news-bumi",
    category: "news",
    prompt: "Apa risiko yang diberitakan tentang BUMI?",
    symbol: "BUMI",
    expectation: {
      symbol: "BUMI",
      kinds: ["news"],
      sectionContainsAny: ["berita"],
    },
  },
  {
    id: "doc-filing-goto",
    category: "filing",
    prompt: "Jelaskan isi filing terbaru GOTO.",
    symbol: "GOTO",
    expectation: {
      symbol: "GOTO",
      kinds: ["filing"],
      sectionContainsAny: ["ikhtisar", "risiko", "keuangan"],
    },
  },
  {
    id: "doc-performance-adro",
    category: "performance",
    prompt: "Bagaimana kinerja laba ADRO di laporan terbaru?",
    symbol: "ADRO",
    expectation: {
      symbol: "ADRO",
      kinds: ["filing"],
      sectionContainsAny: ["kinerja", "laba"],
    },
  },
];
