import type { DisplayMessage } from "./types";

export const MAX_DISPLAY_MESSAGES = 20;
export const MAX_DISPLAY_BYTES = 2_000_000;
export const MAX_DISPLAY_TEXT = 4_000;
export const MAX_DISPLAY_IMAGES = 4;
export const MAX_DISPLAY_IMAGE_CHARS = 250_000;
export const MAX_DISPLAY_RICH_CHARS = 400_000;

const IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i;

function sanitizeText(value: unknown, max = MAX_DISPLAY_TEXT): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function sanitizeRich(
  value: unknown
): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  try {
    const serialized = JSON.stringify(value);
    if (serialized.length > MAX_DISPLAY_RICH_CHARS) return undefined;
    return JSON.parse(serialized) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function sanitizeImages(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const images = value
    .filter(
      (image): image is string =>
        typeof image === "string" &&
        image.length <= MAX_DISPLAY_IMAGE_CHARS &&
        IMAGE_DATA_URL.test(image)
    )
    .slice(0, MAX_DISPLAY_IMAGES);
  return images.length > 0 ? images : undefined;
}

export type DisplaySanitizeResult =
  | { ok: true; messages: DisplayMessage[] }
  | { ok: false; reason: "invalid" | "too_large" };

/**
 * Bound untrusted display snapshots before they enter the session store.
 * Invalid entries are dropped; a payload beyond the total cap is rejected.
 */
export function sanitizeDisplayMessages(
  value: unknown
): DisplaySanitizeResult {
  if (!Array.isArray(value)) return { ok: false, reason: "invalid" };

  const messages: DisplayMessage[] = [];
  for (const item of value.slice(-MAX_DISPLAY_MESSAGES)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    if (
      typeof raw.id !== "string" ||
      (raw.sender !== "user" && raw.sender !== "assistant") ||
      typeof raw.text !== "string" ||
      typeof raw.timestamp !== "string"
    ) {
      continue;
    }

    const message: DisplayMessage = {
      id: raw.id.slice(0, 128),
      sender: raw.sender,
      text: sanitizeText(raw.text),
      timestamp: raw.timestamp.slice(0, 64),
    };
    const images = sanitizeImages(raw.images);
    if (images) message.images = images;
    const stockCard = sanitizeRich(raw.stockCard);
    if (stockCard) message.stockCard = stockCard;
    const compareCard = sanitizeRich(raw.compareCard);
    if (compareCard) message.compareCard = compareCard;
    const factCheckCard = sanitizeRich(raw.factCheckCard);
    if (factCheckCard) message.factCheckCard = factCheckCard;

    messages.push(message);
  }

  try {
    if (JSON.stringify(messages).length > MAX_DISPLAY_BYTES) {
      return { ok: false, reason: "too_large" };
    }
  } catch {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, messages };
}
