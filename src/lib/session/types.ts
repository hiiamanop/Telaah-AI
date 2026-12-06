export type SessionRole = "user" | "assistant";

export interface SessionMessage {
  role: SessionRole;
  text: string;
  at: string;
  /** Active issuer when the message was recorded; used to keep history scoped. */
  symbol?: string | null;
}

export interface DisplayMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  timestamp: string;
  images?: string[];
  stockCard?: Record<string, unknown>;
  compareCard?: Record<string, unknown>;
  factCheckCard?: Record<string, unknown>;
}

export interface SessionMeta {
  id: string;
  ownerId: string;
  activeSymbol: string | null;
  activeReportId: string | null;
  summary: string;
  title: string;
  displayEpoch: number;
  claims: string[];
  preferences: Record<string, string>;
  discoverable?: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface SessionContext extends SessionMeta {
  messages: SessionMessage[];
  displayMessages?: DisplayMessage[];
}

export interface SessionIndexEntry {
  id: string;
  activeSymbol: string | null;
  createdAt: string;
  updatedAt: string;
  title: string;
  displayEpoch: number;
  expiresAt: string;
}

export interface SessionIndex {
  ids: string[];
  entries?: Record<string, SessionIndexEntry>;
}

export type SessionSummary = Omit<SessionIndexEntry, "expiresAt">;
