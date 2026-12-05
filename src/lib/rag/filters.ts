import type { DocumentChunk, DocumentSearchFilter } from "./types";

export function matchesDocumentFilter(
  chunk: DocumentChunk,
  filter?: DocumentSearchFilter
): boolean {
  if (!filter) return true;

  if (filter.symbol) {
    const expected = filter.symbol.toUpperCase().replace(".JK", "");
    if (chunk.symbol.toUpperCase() !== expected) return false;
  }

  if (filter.kinds && filter.kinds.length > 0) {
    if (!filter.kinds.includes(chunk.kind)) return false;
  }

  if (filter.sources && filter.sources.length > 0) {
    const source = chunk.metadata.source.toLowerCase();
    if (!filter.sources.some((item) => item.toLowerCase() === source)) {
      return false;
    }
  }

  if (filter.periodEnd && chunk.metadata.periodEnd !== filter.periodEnd) {
    return false;
  }

  const published = Date.parse(chunk.metadata.publishedAt);
  if (filter.publishedFrom) {
    const from = Date.parse(filter.publishedFrom);
    if (Number.isFinite(from) && (!Number.isFinite(published) || published < from)) {
      return false;
    }
  }
  if (filter.publishedTo) {
    const to = Date.parse(filter.publishedTo);
    if (Number.isFinite(to) && (!Number.isFinite(published) || published > to)) {
      return false;
    }
  }

  return true;
}
