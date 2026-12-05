import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface EvalLock {
  path: string;
  release(): void;
}

export interface AcquireLockOptions {
  root?: string;
  staleMs?: number;
}

function lockPathFor(root: string, name: string): string {
  return path.join(root, "data", "locks", `${name}.lock`);
}

export function acquireEvalLock(
  name = "rag-cli",
  options: AcquireLockOptions = {}
): EvalLock {
  const root = options.root ?? process.cwd();
  const lockPath = lockPathFor(root, name);
  const staleMs = options.staleMs ?? 2 * 60 * 60 * 1000;

  fs.mkdirSync(path.dirname(lockPath), { recursive: true });

  try {
    fs.mkdirSync(lockPath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "EEXIST") throw error;

    let stale = false;
    try {
      stale = Date.now() - fs.statSync(lockPath).mtimeMs > staleMs;
    } catch {
      stale = false;
    }

    if (!stale) {
      let owner = "";
      try {
        owner = fs.readFileSync(path.join(lockPath, "owner.json"), "utf8");
      } catch {
        owner = "";
      }
      throw new Error(
        `Another CLI run holds ${lockPath}${owner ? `: ${owner}` : ""}`
      );
    }

    fs.rmSync(lockPath, { recursive: true, force: true });
    fs.mkdirSync(lockPath);
  }

  fs.writeFileSync(
    path.join(lockPath, "owner.json"),
    JSON.stringify({
      pid: process.pid,
      host: os.hostname(),
      startedAt: new Date().toISOString(),
    })
  );

  let released = false;
  return {
    path: lockPath,
    release() {
      if (released) return;
      released = true;
      fs.rmSync(lockPath, { recursive: true, force: true });
    },
  };
}

export async function withEvalLock<T>(
  name: string,
  fn: () => Promise<T>,
  options: AcquireLockOptions = {}
): Promise<T> {
  const lock = acquireEvalLock(name, options);
  try {
    return await fn();
  } finally {
    lock.release();
  }
}
