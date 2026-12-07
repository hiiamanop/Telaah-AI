import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  clearChatSessions,
  deleteChatSession,
  getChatImage,
  getChatSession,
  listChatSessions,
  ownerStorageKey,
  patchChatSession,
  putChatImage,
  putChatSession,
} from "../store";

let tempDir = "";

beforeEach(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), "telaah-chat-"));
  vi.stubEnv("CHAT_STORE_DIR", path.join(tempDir, "chat"));
  vi.stubEnv("CHAT_IMAGE_DIR", path.join(tempDir, "images"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(tempDir, { recursive: true, force: true });
});

function session(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    title: "Analisis BBCA",
    date: "7 Des 2026",
    messages: [
      {
        id: "m1",
        sender: "user",
        timestamp: "10:00",
        text: "Analisis BBCA",
      },
      {
        id: "m2",
        sender: "assistant",
        timestamp: "10:01",
        text: "BBCA adalah bank.",
      },
    ],
    ...overrides,
  };
}

describe("server-owned chat store", () => {
  it("stores sessions per owner and hides them from other owners", async () => {
    await putChatSession("owner-a", "chat_1", session("chat_1"));

    expect((await listChatSessions("owner-a")).map((item) => item.id)).toEqual([
      "chat_1",
    ]);
    expect(await getChatSession("owner-a", "chat_1")).not.toBeNull();
    expect(await listChatSessions("owner-b")).toEqual([]);
    expect(await getChatSession("owner-b", "chat_1")).toBeNull();
  });

  it("keeps pinned sessions first and supports pin patches", async () => {
    await putChatSession("owner-a", "chat_1", session("chat_1"));
    await putChatSession("owner-a", "chat_2", session("chat_2"));
    await patchChatSession("owner-a", "chat_1", { isPinned: true });

    const list = await listChatSessions("owner-a");
    expect(list[0].id).toBe("chat_1");
    expect(list[0].isPinned).toBe(true);
  });

  it("deletes one session and clears the rest", async () => {
    await putChatSession("owner-a", "chat_1", session("chat_1"));
    await putChatSession("owner-a", "chat_2", session("chat_2"));

    expect(await deleteChatSession("owner-a", "chat_1")).toBe(true);
    expect((await listChatSessions("owner-a")).map((item) => item.id)).toEqual([
      "chat_2",
    ]);

    expect(await clearChatSessions("owner-a")).toBe(1);
    expect(await listChatSessions("owner-a")).toEqual([]);
  });

  it("rejects invalid session ids and oversized images", async () => {
    await expect(
      putChatSession("owner-a", "../escape", session("../escape"))
    ).rejects.toThrow("Invalid chat session.");

    const dataUrl = `data:image/png;base64,${Buffer.alloc(
      2 * 1024 * 1024 + 1
    ).toString("base64")}`;
    await expect(putChatImage("owner-a", dataUrl)).rejects.toThrow(
      "Image is too large."
    );
  });

  it("stores images by content hash and scopes them to the owner", async () => {
    // 1x1 transparent PNG
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const url = await putChatImage("owner-a", `data:image/png;base64,${png}`);
    const owner = ownerStorageKey("owner-a");
    expect(url.startsWith(`/api/chat/images/${owner}/`)).toBe(true);

    const file = url.split("/").pop()!;
    const image = await getChatImage(owner, file);
    expect(image?.contentType).toBe("image/png");
    expect(image?.buffer.length).toBeGreaterThan(0);
    expect(await getChatImage(ownerStorageKey("owner-b"), file)).toBeNull();
  });
});
