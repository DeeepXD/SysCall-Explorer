import { create } from "zustand";
import type {
  ImportedSession,
  SyscallEvent,
  TraceSession,
  TraceStatus,
} from "../../types/domain";
import { useSettingsStore } from "../../app/settingsStore";
import { appendRetained } from "./retention";
import { useSelectionStore } from "./selectionStore";

export type TraceMode =
  "idle" | "starting" | "tracing" | "stopping" | "ended" | "error" | "imported";

interface TraceState {
  mode: TraceMode;
  session: TraceSession | null;
  events: SyscallEvent[];
  paused: boolean;
  backendDropped: number;
  evicted: number;
  error: string | null;
  statusMessage: string | null;
  pendingStatus: TraceStatus | null;
  setMode: (mode: TraceMode) => void;
  setSession: (session: TraceSession) => void;
  append: (event: SyscallEvent) => void;
  handleStatus: (status: TraceStatus) => void;
  setBackendDropped: (dropped: number) => void;
  setPaused: (paused: boolean) => void;
  clear: () => void;
  reset: () => void;
  fail: (message: string) => void;
  loadImported: (document: ImportedSession) => void;
}

const initialState = {
  mode: "idle" as TraceMode,
  session: null,
  events: [] as SyscallEvent[],
  paused: false,
  backendDropped: 0,
  evicted: 0,
  error: null,
  statusMessage: null,
  pendingStatus: null,
};

export const useTraceStore = create<TraceState>((set, get) => ({
  ...initialState,
  setMode: (mode) =>
    set({ mode, error: mode === "starting" ? null : get().error }),
  setSession: (session) => {
    const pendingStatus = get().pendingStatus;
    set({
      session,
      mode: "tracing",
      error: null,
      statusMessage: null,
      pendingStatus: null,
    });
    if (pendingStatus?.sessionId === session.id)
      get().handleStatus(pendingStatus);
  },
  append: (event) => {
    const session = get().session;
    if (session && session.id !== event.sessionId) return;
    const retained = appendRetained(
      get().events,
      event,
      useSettingsStore.getState().eventRetention,
    );
    set({ events: retained.values, evicted: get().evicted + retained.evicted });
  },
  handleStatus: (status) => {
    const session = get().session;
    if (status.state === "started") return;
    if (!session) {
      set({ pendingStatus: status });
      if (status.state === "error")
        set({ mode: "error", error: status.message ?? "The trace failed." });
      return;
    }
    if (session && status.sessionId !== session.id) return;
    if (status.state === "error") {
      set({
        mode: "error",
        error: status.message ?? "The trace failed.",
        statusMessage: null,
        paused: false,
      });
    } else if (status.state === "ended") {
      set({
        mode: "ended",
        error: null,
        statusMessage: status.message,
        paused: false,
      });
    }
  },
  setBackendDropped: (backendDropped) => set({ backendDropped }),
  setPaused: (paused) => set({ paused }),
  clear: () => {
    useSelectionStore.getState().selectEvent(null);
    set({ events: [], backendDropped: 0, evicted: 0 });
  },
  reset: () => {
    useSelectionStore.getState().selectEvent(null);
    set(initialState);
  },
  fail: (error) =>
    set({ mode: "error", error, statusMessage: null, paused: false }),
  loadImported: (document) => {
    useSelectionStore.getState().selectEvent(null);
    const retention = useSettingsStore.getState().eventRetention;
    const id =
      document.events[0]?.sessionId ??
      `imported:${document.metadata.traceStartTime}`;
    set({
      ...initialState,
      mode: "imported",
      session: {
        id,
        process: document.metadata.selectedProcess,
        backend: document.metadata.backendName,
        startedAt: document.metadata.traceStartTime,
      },
      events: document.events.slice(-retention),
      evicted: Math.max(0, document.events.length - retention),
    });
  },
}));
