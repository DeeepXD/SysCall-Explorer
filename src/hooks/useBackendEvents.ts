import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import type { DropNotice, SyscallEvent, TraceStatus } from "../types/domain";
import { useTraceStore } from "../features/tracing/traceStore";

export function useBackendEvents(): void {
  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    void Promise.all([
      listen<SyscallEvent>("trace://event", ({ payload }) =>
        useTraceStore.getState().append(payload),
      ),
      listen<TraceStatus>("trace://status", ({ payload }) =>
        useTraceStore.getState().handleStatus(payload),
      ),
      listen<DropNotice>("trace://dropped", ({ payload }) =>
        useTraceStore.getState().setBackendDropped(payload.dropped),
      ),
    ])
      .then((callbacks) => {
        if (disposed) callbacks.forEach((callback) => callback());
        else unlisteners.push(...callbacks);
      })
      .catch(() => {
        // Event registration errors surface through command calls in normal Tauri use.
      });

    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);
}
