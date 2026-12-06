import type { DisplayMessage } from "@/lib/session/types";
import type { ChatMessage } from "./types";

export function hasRichDisplay(messages: ChatMessage[]): boolean {
  return messages.some(
    (message) =>
      Boolean(message.images?.length) ||
      Boolean(message.stockCard) ||
      Boolean(message.compareCard) ||
      Boolean(message.factCheckCard)
  );
}

export function toDisplayMessages(messages: ChatMessage[]): DisplayMessage[] {
  return messages.map((message) => {
    const display: DisplayMessage = {
      id: message.id,
      sender: message.sender,
      text: message.text,
      timestamp: message.timestamp,
    };
    if (message.images?.length) display.images = message.images;
    if (message.stockCard) {
      display.stockCard = message.stockCard as unknown as Record<
        string,
        unknown
      >;
    }
    if (message.compareCard) {
      display.compareCard = message.compareCard as unknown as Record<
        string,
        unknown
      >;
    }
    if (message.factCheckCard) {
      display.factCheckCard = message.factCheckCard as unknown as Record<
        string,
        unknown
      >;
    }
    return display;
  });
}

export function fromDisplayMessages(
  messages: DisplayMessage[]
): ChatMessage[] {
  return messages.map((message) => ({
    id: message.id,
    sender: message.sender,
    text: message.text,
    timestamp: message.timestamp,
    images: message.images,
    stockCard: message.stockCard as ChatMessage["stockCard"],
    compareCard: message.compareCard as ChatMessage["compareCard"],
    factCheckCard: message.factCheckCard as ChatMessage["factCheckCard"],
  }));
}

/**
 * Keep the visible transcript when the active issuer changes. The old
 * `reset` flag is retained for callers, but symbol changes now clear the
 * active report and summary instead of erasing chat history.
 */
export function selectReportTurn(
  messages: ChatMessage[],
  _reset: boolean
): ChatMessage[] {
  return messages;
}

export function mergeDisplayOverlay(
  localMessages: ChatMessage[],
  displayMessages: ChatMessage[]
): ChatMessage[] {
  if (displayMessages.length === 0) return localMessages;
  if (localMessages.length === 0) return displayMessages;

  const size = Math.min(displayMessages.length, localMessages.length);
  const displayTail = displayMessages.slice(-size);
  const localTail = localMessages.slice(-size);
  const aligns = displayTail.every(
    (message, index) =>
      message.sender === localTail[index].sender &&
      (message.sender === "assistant" ||
        message.text === localTail[index].text.slice(0, 4000))
  );
  return aligns
    ? [...localMessages.slice(0, localMessages.length - size), ...displayTail]
    : localMessages;
}
