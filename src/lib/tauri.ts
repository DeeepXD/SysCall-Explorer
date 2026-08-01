import { invoke } from "@tauri-apps/api/core";
import type {
  ImportedSession,
  ProcessInfo,
  TraceSession,
} from "../types/domain";

interface BackendError {
  code?: string;
  message?: string;
}

export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null) {
    const backendError = error as BackendError;
    if (typeof backendError.message === "string") return backendError.message;
  }
  return "An unexpected local application error occurred.";
}

export const backend = {
  listProcesses: () => invoke<ProcessInfo[]>("list_processes"),
  startTrace: (pid: number) => invoke<TraceSession>("start_trace", { pid }),
  stopTrace: (sessionId: string) => invoke<void>("stop_trace", { sessionId }),
  setPaused: (sessionId: string, paused: boolean) =>
    invoke<void>("set_trace_paused", { sessionId, paused }),
  exportSession: (request: unknown) =>
    invoke<string>("export_session", { request }),
  openSession: (path: string) =>
    invoke<ImportedSession>("open_session", { path }),
};
