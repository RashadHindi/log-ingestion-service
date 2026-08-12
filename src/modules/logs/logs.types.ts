export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogAttributeValue = string | number | boolean;

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  service: string;
  message: string;
  attributes?: Record<string, LogAttributeValue>;
}

export interface RejectedLog {
  index: number;
  reason: string;
}

export interface LogQuery {
  service?: string;
  level?: LogLevel;
  since?: string;
  until?: string;
  attributes: Record<string, string>;
  q?: string;
  limit: number;
  cursor?: LogCursor;
}

export interface StoredLog {
  id: string;
  timestamp: string;
  level: LogLevel;
  service: string;
  message: string;
  attributes: Record<string, LogAttributeValue>;
}

export interface LogCursor {
  timestamp: string;
  id: string;
}