import { lookup } from "node:dns/promises";
import net from "node:net";

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "metadata.google.internal.",
]);

export function isPrivateIp(address: string): boolean {
  const version = net.isIP(address);
  if (version === 4) {
    const parts = address.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }

  if (version === 6) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
      return true;
    }
    if (lower.startsWith("ff")) return true;
    if (lower.startsWith("::ffff:")) {
      return isPrivateIp(lower.slice("::ffff:".length));
    }
    return false;
  }

  return false;
}

/**
 * Validate a URL before making a server-side request. This blocks credentials
 * in URLs, non-HTTP schemes, local hostnames, and any DNS result that points at
 * a private, loopback, link-local, or reserved address.
 */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("URL tidak valid.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Hanya URL HTTP/HTTPS yang diizinkan.");
  }
  if (url.username || url.password) {
    throw new Error("URL dengan kredensial tidak diizinkan.");
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname) throw new Error("Hostname kosong.");
  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".local")) {
    throw new Error("Hostname internal tidak diizinkan.");
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error("Alamat IP private/lokal tidak diizinkan.");
    }
    return url;
  }

  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (addresses.length === 0) {
    throw new Error("Hostname tidak dapat di-resolve.");
  }
  if (addresses.some((entry) => isPrivateIp(entry.address))) {
    throw new Error("Hostname mengarah ke alamat private/lokal.");
  }

  return url;
}

function allowedContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const value = contentType.toLowerCase();
  return (
    value.includes("text/html") ||
    value.includes("text/plain") ||
    value.includes("application/xhtml+xml")
  );
}

async function readBoundedText(
  response: Response,
  maxBytes: number
): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error("Response terlalu besar.");
  }
  if (!response.body) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        throw new Error("Response terlalu besar.");
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  text += decoder.decode();
  return text;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  truncateChars?: number;
}

/**
 * Fetch a public HTML/text URL with SSRF protections, a timeout, a response
 * size cap, and manual redirect validation. This is for untrusted URLs from
 * screenshots or model output; it must not be used for internal services.
 */
export async function safeFetchText(
  raw: string,
  options: SafeFetchOptions = {}
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const truncateChars = options.truncateChars ?? 3_500;
  let url = await assertPublicUrl(raw);

  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    const response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
      },
    });

    if (response.status >= 300 && response.status < 400) {
      if (redirect === MAX_REDIRECTS) throw new Error("Terlalu banyak redirect.");
      const location = response.headers.get("location");
      if (!location) throw new Error("Redirect tanpa location.");
      url = await assertPublicUrl(new URL(location, url).toString());
      continue;
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    if (!allowedContentType(response.headers.get("content-type"))) {
      throw new Error("Content-Type tidak diizinkan.");
    }

    const text = await readBoundedText(response, maxBytes);
    return text.slice(0, truncateChars);
  }

  throw new Error("Redirect tidak valid.");
}
