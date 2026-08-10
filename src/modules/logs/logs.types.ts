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