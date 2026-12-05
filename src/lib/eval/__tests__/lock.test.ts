import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { acquireEvalLock, withEvalLock } from "../lock";

const roots: string[] = [];

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "telaah-lock-"));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe("eval lock", () => {
  it("blocks a second concurrent holder", () => {
    const root = tempRoot();
    const lock = acquireEvalLock("rag-cli", { root });
    expect(() => acquireEvalLock("rag-cli", { root })).toThrow(
      /Another CLI run holds/
    );
    lock.release();
    const next = acquireEvalLock("rag-cli", { root });
    next.release();
  });

  it("releases the lock after withEvalLock finishes or fails", async () => {
    const root = tempRoot();
    await withEvalLock("rag-cli", async () => "ok", { root });
    const lock = acquireEvalLock("rag-cli", { root });
    lock.release();

    await expect(
      withEvalLock(
        "rag-cli",
        async () => {
          throw new Error("boom");
        },
        { root }
      )
    ).rejects.toThrow("boom");

    const afterFailure = acquireEvalLock("rag-cli", { root });
    afterFailure.release();
  });

  it("reclaims a stale lock", () => {
    const root = tempRoot();
    const lock = acquireEvalLock("rag-cli", { root });
    const stale = new Date(Date.now() - 3 * 60 * 60 * 1000);
    fs.utimesSync(lock.path, stale, stale);
    const next = acquireEvalLock("rag-cli", { root });
    next.release();
  });
});
