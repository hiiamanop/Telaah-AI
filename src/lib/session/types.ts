export type SessionRole = "user" | "assistant";

export interface SessionMessage {
  role: SessionRole;
  text: string;
  at: string;
}

export interface SessionContext {
  id: string;
  ownerId: string;
  activeSymbol: string | null;
  activeReportId: string | null;
  summary: string;
  messages: SessionMessage[];
  claims: string[];
  preferences: Record<string, string>;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}
