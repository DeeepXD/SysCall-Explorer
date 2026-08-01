export const CATEGORIES = [
  "file",
  "network",
  "process",
  "memory",
  "signal",
  "time",
  "security",
  "other",
] as const;

export type EventCategory = (typeof CATEGORIES)[number];

export interface ProcessInfo {
  pid: number;
  name: string;
  executablePath: string | null;
  commandLine: string | null;
  user: string | null;
  cpuUsage: number;
  memoryBytes: number;
  status: string;
}

export interface SyscallEvent {
  id: string;
  sessionId: string;
  pid: number;
  threadId: number;
  processName: string;
  timestamp: number | null;
  duration: number | null;
  syscallName: string;
  arguments: string;
  result: string | null;
  errno: string | null;
  category: EventCategory;
  rawLine: string;
}

export interface TraceSession {
  id: string;
  process: ProcessInfo;
  backend: string;
  startedAt: string;
}

export interface TraceStatus {
  sessionId: string;
  state: "started" | "stopped" | "ended" | "error";
  message: string | null;
}

export interface DropNotice {
  sessionId: string;
  dropped: number;
}

export interface TraceFilters {
  categories: EventCategory[];
  syscall: string;
  pid: string;
  text: string;
}

export interface SessionMetadata {
  applicationVersion: string;
  traceStartTime: string;
  traceEndTime: string | null;
  selectedProcess: ProcessInfo;
  backendName: string;
  eventCount: number;
  filtersUsed: TraceFilters;
}

export interface ImportedSession {
  metadata: SessionMetadata;
  events: SyscallEvent[];
}
