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

export function shouldUseServerDisplay(
  serverMessages: ChatMessage[],
  localMessages: ChatMessage[]
): boolean {
  if (serverMessages.length === 0) return false;
  if (serverMessages.length > localMessages.length) return true;
  return (
    serverMessages.length === localMessages.length &&
    !hasRichDisplay(localMessages)
  );
}
