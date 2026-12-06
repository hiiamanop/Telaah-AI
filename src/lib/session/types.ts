export type SessionRole = "user" | "assistant";

export interface SessionMessage {
  role: SessionRole;
  text: string;
  at: string;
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

export interface SessionContext {
  id: string;
  ownerId: string;
  activeSymbol: string | null;
  activeReportId: string | null;
  summary: string;
  messages: SessionMessage[];
  displayMessages?: DisplayMessage[];
  displayEpoch?: number;
  claims: string[];
  preferences: Record<string, string>;
  discoverable?: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface SessionIndex {
  ids: string[];
}

export interface SessionSummary {
  id: string;
  activeSymbol: string | null;
  createdAt: string;
  updatedAt: string;
  title: string;
  messages: SessionMessage[];
  displayEpoch?: number;
}
