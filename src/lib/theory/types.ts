export type TheoryDomain = "fundamental" | "technical" | "risk" | "market";

export interface TheoryDocument {
  id: string;
  domain: TheoryDomain;
  topic: string;
  title: string;
  text: string;
  source: string;
  sourceUrl?: string;
  version: string;
  language: "id" | "en";
  publishedAt?: string;
}

export interface TheoryChunk {
  id: string;
  evidenceId: string;
  documentId: string;
  domain: TheoryDomain;
  topic: string;
  title: string;
  section: string;
  text: string;
  source: string;
  sourceUrl?: string;
  version: string;
  language: "id" | "en";
  contentHash: string;
  ordinal: number;
}

export interface TheorySearchHit {
  chunk: TheoryChunk;
  score: number;
  lexicalScore?: number;
}
