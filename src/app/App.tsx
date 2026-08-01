import { useCallback, useEffect, useMemo, useRef } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { TraceToolbar } from "../components/TraceToolbar";
import { StatusBar } from "../components/StatusBar";
import { FilterBar } from "../features/filters/FilterBar";
import { useFilterStore } from "../features/filters/filterStore";
import { ProcessSidebar } from "../features/processes/ProcessSidebar";
import { useProcessStore } from "../features/processes/processStore";
import { EventDetails } from "../features/tracing/EventDetails";
import { EventTable } from "../features/tracing/EventTable";
import { useTraceStore } from "../features/tracing/traceStore";
import { useBackendEvents } from "../hooks/useBackendEvents";
import { backend, errorMessage } from "../lib/tauri";

export function App(): React.JSX.Element {
  useBackendEvents();
  const refreshInFlight = useRef(false);
  const {
    processes,
    selectedPid,
    setProcesses,
    setLoading,
    setError: setProcessError,
  } = useProcessStore();
  const trace = useTraceStore();
  const filters = useFilterStore();
  const selectedProcess = useMemo(
    () =>
      trace.session?.process ??
      processes.find((process) => process.pid === selectedPid) ??
      null,
    [processes, selectedPid, trace.session],
  );

  const refreshProcesses = useCallback(async () => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    try {
      setProcesses(await backend.listProcesses());
    } catch (error) {
      setProcessError(errorMessage(error));
    } finally {
      refreshInFlight.current = false;
    }
  }, [setProcessError, setProcesses]);

  useEffect(() => {
    setLoading(true);
    void refreshProcesses();
    const interval = window.setInterval(() => void refreshProcesses(), 2_000);
    return () => window.clearInterval(interval);
  }, [refreshProcesses, setLoading]);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLocaleLowerCase() === "f"
      ) {
        event.preventDefault();
        document.getElementById("global-search")?.focus();
      }
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const startTrace = async () => {
    if (selectedPid === null) return;
    trace.reset();
    trace.setMode("starting");
    try {
      trace.setSession(await backend.startTrace(selectedPid));
    } catch (error) {
      trace.fail(errorMessage(error));
    }
  };

  const stopTrace = async () => {
    if (!trace.session) return;
    trace.setMode("stopping");
    try {
      await backend.stopTrace(trace.session.id);
      trace.setMode("ended");
      trace.setPaused(false);
    } catch (error) {
      trace.fail(errorMessage(error));
    }
  };

  const togglePause = async () => {
    if (!trace.session) return;
    const paused = !trace.paused;
    try {
      await backend.setPaused(trace.session.id, paused);
      trace.setPaused(paused);
    } catch (error) {
      trace.fail(errorMessage(error));
    }
  };

  const openSession = async () => {
    try {
      const path = await open({
        multiple: false,
        directory: false,
        filters: [
          { name: "SysCall Explorer sessions", extensions: ["json", "jsonl"] },
        ],
      });
      if (typeof path !== "string") return;
      trace.loadImported(await backend.openSession(path));
    } catch (error) {
      trace.fail(errorMessage(error));
    }
  };

  const exportSession = async () => {
    if (!trace.session) return;
    try {
      const suggested = `syscall-trace-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
      const path = await save({
        defaultPath: suggested,
        filters: [
          { name: "JSON session", extensions: ["json"] },
          { name: "JSON Lines session", extensions: ["jsonl"] },
        ],
      });
      if (!path) return;
      const separator = path.lastIndexOf("/");
      const directory = separator === 0 ? "/" : path.slice(0, separator);
      const filename = path.slice(separator + 1);
      if (!directory || !filename)
        throw new Error("Choose a filename inside an existing directory.");
      const format = filename.toLocaleLowerCase().endsWith(".jsonl")
        ? "jsonl"
        : "json";
      await backend.exportSession({
        directory,
        filename,
        format,
        metadata: {
          applicationVersion: "0.1.0",
          traceStartTime: trace.session.startedAt,
          traceEndTime: new Date().toISOString(),
          selectedProcess: trace.session.process,
          backendName: trace.session.backend,
          eventCount: trace.events.length,
          filtersUsed: filters.snapshot(),
        },
        events: trace.events,
      });
    } catch (error) {
      trace.fail(errorMessage(error));
    }
  };

  return (
    <div className="grid h-full w-full grid-cols-[286px_minmax(0,1fr)] grid-rows-[42px_minmax(0,1fr)_204px_24px] bg-canvas text-ink">
      <TraceToolbar
        selectedProcess={selectedProcess}
        onStart={() => void startTrace()}
        onStop={() => void stopTrace()}
        onPause={() => void togglePause()}
        onOpen={() => void openSession()}
        onExport={() => void exportSession()}
      />
      <ProcessSidebar />
      <main className="flex min-h-0 min-w-0 flex-col">
        <FilterBar />
        {trace.error && (
          <div
            role="alert"
            className="border-b border-red-900 bg-[#271719] px-3 py-2 text-xs text-red-200"
          >
            {trace.error}
          </div>
        )}
        {!trace.error && trace.statusMessage && (
          <div
            role="status"
            className="border-b border-[#39424d] bg-[#171c22] px-3 py-2 text-xs text-[#b9c2cd]"
          >
            {trace.statusMessage}
          </div>
        )}
        <EventTable />
      </main>
      <div className="col-span-2 min-h-0">
        <EventDetails />
      </div>
      <StatusBar />
    </div>
  );
}
