import { callOpenRouter } from "@/lib/agent/openrouter";
import type { EmbeddingFn } from "@/lib/vector/embeddings";
import {
  hasIssuerCompanyName,
  hasIssuerReference,
  retrieveTheoryKnowledge,
  routeTheoryQuery,
} from "./retrieval";
import type { TheoryStore } from "./store";
import type { TheorySearchHit } from "./types";

export interface TheoryAnswer {
  answer: string;
  citations: string[];
  hits: TheorySearchHit[];
  usedFallback: boolean;
  fallbackReason?: "empty" | "validation_failed" | "generate_error";
}

export interface TheoryAnswerOptions {
  limit?: number;
  store?: TheoryStore;
  embed?: EmbeddingFn;
  generate?: (input: {
    systemPrompt: string;
    userPrompt: string;
  }) => Promise<string>;
}

const SYSTEM_PROMPT = `Anda adalah pengajar riset pasar modal untuk Telaah 360.
Jawab pertanyaan konsep secara formal, ringkas, dan edukatif dalam bahasa Indonesia.
Gunakan HANYA sumber teori yang diberikan.
Setiap klaim utama harus menyertakan sitasi [theory_...] dari sumber.
Jangan menyebut harga terkini, ticker emiten, flow, atau level trading yang tidak ada di sumber.
Jangan memberikan rekomendasi beli/jual atau target harga.
Jelaskan asumsi, batas, dan risiko penyalahgunaan konsep bila relevan.
Jika sumber tidak cukup, katakan bagian yang belum tersedia.`;

function sourcesFor(hits: TheorySearchHit[]): string {
  return hits
    .map(
      (hit) =>
        `[${hit.chunk.evidenceId}] ${hit.chunk.title} — ${hit.chunk.section}\n` +
        `${hit.chunk.text}\nSumber: ${hit.chunk.source}`
    )
    .join("\n\n");
}

function fallbackResult(
  hits: TheorySearchHit[],
  fallbackReason: "empty" | "validation_failed" | "generate_error"
): TheoryAnswer {
  const used = hits.slice(0, 2);
  return {
    answer: [
      "Materi teori yang relevan:",
      ...used.map(
        (hit) =>
          `**${hit.chunk.title} — ${hit.chunk.section}**\n` +
          `${hit.chunk.text.slice(0, 700)}\n` +
          `[${hit.chunk.evidenceId}]`
      ),
    ].join("\n\n"),
    citations: used.map((hit) => hit.chunk.evidenceId),
    hits: used,
    usedFallback: true,
    fallbackReason,
  };
}

function ensureCitations(
  answer: string,
  hits: TheorySearchHit[]
): { answer: string; added: boolean } {
  const missing = hits.filter(
    (hit) => !answer.includes(`[${hit.chunk.evidenceId}]`)
  );
  if (missing.length === 0) return { answer, added: false };
  return {
    answer: `${answer.trim()}\n\nSumber teori:\n${missing
      .map(
        (hit) =>
          `[${hit.chunk.evidenceId}] ${hit.chunk.title} — ${
            hit.chunk.sourceUrl ?? hit.chunk.source
          }`
      )
      .join("\n")}`,
    added: true,
  };
}

function hasIssuerMention(answer: string): boolean {
  const tokens = answer.match(/\b[A-Z]{4}\b/g) ?? [];
  if (tokens.some((token) => hasIssuerReference(token))) return true;
  if (hasIssuerCompanyName(answer)) return true;
  const contextualTicker = answer.match(
    /\b(?:saham|emiten|kode|ticker)\s+([A-Za-z]{4})\b/i
  );
  return Boolean(
    contextualTicker && hasIssuerReference(contextualTicker[1])
  );
}

function validateGeneratedAnswer(
  answer: string,
  citations: string[]
): boolean {
  const used = [...answer.matchAll(/\[([^\]]+)\]/g)].map((match) =>
    match[1].trim().toLowerCase()
  );
  if (used.some((citation) => !citations.includes(citation))) {
    return false;
  }
  if (/\bRp\s?\d/i.test(answer)) return false;
  return !hasIssuerMention(answer);
}

export async function answerTheoryQuestion(
  question: string,
  options: TheoryAnswerOptions = {}
): Promise<TheoryAnswer | null> {
  const route = routeTheoryQuery(question);
  if (!route.useTheory) return null;

  const hits = await retrieveTheoryKnowledge(question, {
    limit: options.limit ?? 3,
    store: options.store,
    embed: options.embed,
  });

  if (hits.length === 0) {
    return {
      answer:
        "Materi teori untuk pertanyaan ini belum tersedia di knowledge base. Saya belum bisa menjawab tanpa sumber yang bisa dikutip.",
      citations: [],
      hits: [],
      usedFallback: true,
      fallbackReason: "empty",
    };
  }

  const citations = hits.map((hit) => hit.chunk.evidenceId);
  const generate =
    options.generate ??
    ((input: { systemPrompt: string; userPrompt: string }) =>
      callOpenRouter<string>({
        systemPrompt: input.systemPrompt,
        userPrompt: input.userPrompt,
        responseFormat: "text",
        temperature: 0.2,
      }));

  const userPrompt = [
    `Pertanyaan: ${question}`,
    "",
    "Sumber teori:",
    sourcesFor(hits),
    "",
    "Jawab hanya berdasarkan sumber di atas dan sertakan sitasi.",
  ].join("\n");

  try {
    const generated = await generate({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt,
    });
    const answer = generated.trim();
    if (!answer) return fallbackResult(hits, "empty");

    const cited = ensureCitations(answer, hits);
    if (!validateGeneratedAnswer(cited.answer, citations)) {
      return fallbackResult(hits, "validation_failed");
    }
    return {
      answer: cited.answer,
      citations,
      hits,
      usedFallback: false,
    };
  } catch {
    return fallbackResult(hits, "generate_error");
  }
}
