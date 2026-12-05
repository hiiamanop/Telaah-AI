import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  documentIndexVersionFromPath,
  getDocumentIndexVersion,
} from "../service";

const tempDirs: string[] = [];

function makeTempFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "telaah-rag-version-"));
  tempDirs.push(dir);
  const file = path.join(dir, "bm25.json");
  fs.writeFileSync(file, "{}");
  return file;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("document index version", () => {
  it("returns rag-empty when the snapshot is missing", () => {
    expect(
      documentIndexVersionFromPath(
        path.join(os.tmpdir(), `missing-${Date.now()}.json`)
      )
    ).toBe("rag-empty");
  });

  it("changes when the snapshot changes", () => {
    const file = makeTempFile();
    const first = documentIndexVersionFromPath(file);
    fs.writeFileSync(file, JSON.stringify({ version: 1, chunks: [] }));
    const second = documentIndexVersionFromPath(file);
    expect(first).toMatch(/^rag-/);
    expect(second).not.toBe(first);
  });

  it("honors the RAG_INDEX_VERSION override", () => {
    const previous = process.env.RAG_INDEX_VERSION;
    process.env.RAG_INDEX_VERSION = "manual-1";
    try {
      expect(getDocumentIndexVersion()).toBe("manual-1");
    } finally {
      if (previous === undefined) delete process.env.RAG_INDEX_VERSION;
      else process.env.RAG_INDEX_VERSION = previous;
    }
  });
});
