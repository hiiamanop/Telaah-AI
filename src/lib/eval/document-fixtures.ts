import {
  DocumentIndex,
  type DocumentDenseStore,
} from "@/lib/rag/document-index";
import {
  retrieveDocuments,
  routeDocumentQuery,
} from "@/lib/rag/retrieval";
import { BM25Index } from "@/lib/rag/sparse";
import type {
  DocumentChunk,
  DocumentKind,
} from "@/lib/rag/types";
import type { DocumentEvalGenerator } from "./document-runner";

interface ChunkSpec {
  id: string;
  symbol: string;
  kind: DocumentKind;
  title: string;
  section: string;
  text: string;
  documentHash: string;
  publishedAt: string;
  periodEnd?: string;
  sourceUrl?: string;
}

function makeFixtureChunk(
  spec: ChunkSpec,
  ordinal: number
): DocumentChunk {
  const contentHash = `content-${spec.id}`;
  return {
    id: spec.id,
    documentId: `idx:${spec.documentHash}`,
    symbol: spec.symbol,
    kind: spec.kind,
    section: spec.section,
    text: spec.text,
    ordinal,
    metadata: {
      symbol: spec.symbol,
      kind: spec.kind,
      title: spec.title,
      source: "IDX",
      sourceUrl:
        spec.sourceUrl ??
        `https://www.idx.co.id/${spec.documentHash}.pdf`,
      publishedAt: spec.publishedAt,
      periodEnd: spec.periodEnd ?? null,
      section: spec.section,
      chunkIndex: ordinal,
      chunkType: "text",
      documentHash: spec.documentHash,
      contentHash,
    },
  };
}

const SPECS: ChunkSpec[] = [
  {
    id: "fixture-bbca-risk",
    symbol: "BBCA",
    kind: "filing",
    title: "Laporan Keuangan 9M 2026",
    section: "Manajemen Risiko",
    text: "Risiko likuiditas meningkat seiring jatuh tempo utang jangka pendek. Manajemen memantau rasio likuiditas dan biaya dana.",
    documentHash: "bbca-9m-2026",
    publishedAt: "2026-10-30T00:00:00.000Z",
    periodEnd: "2026-09-30",
  },
  {
    id: "fixture-bbca-margin",
    symbol: "BBCA",
    kind: "filing",
    title: "Laporan Keuangan 9M 2026",
    section: "Analisis Kinerja",
    text: "Margin bunga bersih turun karena beban pokok dana meningkat dan persaingan suku bunga deposito. Manajemen menjelaskan tekanan margin.",
    documentHash: "bbca-9m-2026",
    publishedAt: "2026-10-30T00:00:00.000Z",
    periodEnd: "2026-09-30",
  },
  {
    id: "fixture-bbca-governance",
    symbol: "BBCA",
    kind: "filing",
    title: "Laporan Keuangan 9M 2026",
    section: "Tata Kelola",
    text: "Tata kelola perusahaan menerapkan kebijakan GCG dan manajemen risiko operasional.",
    documentHash: "bbca-9m-2026",
    publishedAt: "2026-10-30T00:00:00.000Z",
    periodEnd: "2026-09-30",
  },
  {
    id: "fixture-bbca-equity",
    symbol: "BBCA",
    kind: "filing",
    title: "Laporan Keuangan 9M 2026",
    section: "Ekuitas",
    text: "Perubahan ekuitas terutama berasal dari laba periode berjalan dan dividen yang dibayarkan.",
    documentHash: "bbca-9m-2026",
    publishedAt: "2026-10-30T00:00:00.000Z",
    periodEnd: "2026-09-30",
  },
  {
    id: "fixture-bbca-cashflow",
    symbol: "BBCA",
    kind: "filing",
    title: "Laporan Keuangan 9M 2026",
    section: "Arus Kas",
    text: "Arus kas operasi positif, didukung penerimaan kredit dan pendapatan bunga.",
    documentHash: "bbca-9m-2026",
    publishedAt: "2026-10-30T00:00:00.000Z",
    periodEnd: "2026-09-30",
  },
  {
    id: "fixture-bbca-segment",
    symbol: "BBCA",
    kind: "filing",
    title: "Laporan Keuangan 9M 2026",
    section: "Segmen",
    text: "Kinerja segmen usaha menunjukkan segmen kredit konsumer tumbuh dua digit, sementara segmen korporasi stabil.",
    documentHash: "bbca-9m-2026",
    publishedAt: "2026-10-30T00:00:00.000Z",
    periodEnd: "2026-09-30",
  },
  {
    id: "fixture-bbca-dividend",
    symbol: "BBCA",
    kind: "filing",
    title: "Laporan Keuangan 9M 2026",
    section: "Dividen",
    text: "Rencana dividen akan diumumkan setelah RUPS.",
    documentHash: "bbca-9m-2026",
    publishedAt: "2026-10-30T00:00:00.000Z",
    periodEnd: "2026-09-30",
  },
  {
    id: "fixture-tlkm-strategy",
    symbol: "TLKM",
    kind: "filing",
    title: "Laporan Tahunan 2025",
    section: "Strategi dan Prospek",
    text: "Strategi perseroan berfokus pada data center, layanan digital, dan efisiensi jaringan.",
    documentHash: "tlkm-2025",
    publishedAt: "2026-03-20T00:00:00.000Z",
    periodEnd: "2025-12-31",
  },
  {
    id: "fixture-bumi-news",
    symbol: "BUMI",
    kind: "news",
    title: "Berita BUMI 2026",
    section: "Berita",
    text: "Berita BUMI menyoroti risiko arus kas dan belanja modal; manajemen menjelaskan laba bersih serta arus kas bebas negatif.",
    documentHash: "bumi-news-2026",
    publishedAt: "2026-11-25T00:00:00.000Z",
  },
  {
    id: "fixture-goto-filing",
    symbol: "GOTO",
    kind: "filing",
    title: "Laporan Keuangan GOTO 2025",
    section: "Ikhtisar",
    text: "GOTO masih mencatat rugi bersih namun margin membaik.",
    documentHash: "goto-2025",
    publishedAt: "2026-03-28T00:00:00.000Z",
    periodEnd: "2025-12-31",
  },
  {
    id: "fixture-adro-performance",
    symbol: "ADRO",
    kind: "filing",
    title: "Laporan Keuangan ADRO 2025",
    section: "Kinerja Laba",
    text: "Kinerja laba ADRO didukung harga komoditas; laba bersih dan margin meningkat.",
    documentHash: "adro-2025",
    publishedAt: "2026-03-25T00:00:00.000Z",
    periodEnd: "2025-12-31",
  },
];

export const FIXTURE_DOCUMENT_CHUNKS: DocumentChunk[] = SPECS.map(
  (spec, index) => makeFixtureChunk(spec, index)
);

const emptyDenseStore: DocumentDenseStore = {
  upsert: async () => 0,
  search: async () => [],
};

export async function buildFixtureDocumentIndex(): Promise<DocumentIndex> {
  const index = new DocumentIndex({
    dense: emptyDenseStore,
    sparse: new BM25Index(),
    embed: async () => null,
  });
  await index.indexChunks(FIXTURE_DOCUMENT_CHUNKS);
  return index;
}

export function createFixtureDocumentGenerator(): DocumentEvalGenerator {
  let indexPromise: Promise<DocumentIndex> | null = null;
  const getIndex = () => {
    if (!indexPromise) indexPromise = buildFixtureDocumentIndex();
    return indexPromise;
  };

  return async (question) => {
    const index = await getIndex();
    const route = routeDocumentQuery(question.prompt, {
      symbol: question.symbol,
    });
    const started = Date.now();
    const documents = await retrieveDocuments(question.prompt, {
      searcher: index,
      filter: route.filter,
      limit: 5,
    });
    return {
      documents,
      latencyMs: Date.now() - started,
    };
  };
}
