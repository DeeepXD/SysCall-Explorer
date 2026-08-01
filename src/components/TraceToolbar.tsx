import { useSettingsStore } from "../app/settingsStore";
import { useTraceStore } from "../features/tracing/traceStore";
import type { ProcessInfo } from "../types/domain";

interface TraceToolbarProps {
  selectedProcess: ProcessInfo | null;
  onStart: () => void;
  onStop: () => void;
  onPause: () => void;
  onOpen: () => void;
  onExport: () => void;
}

export function TraceToolbar({
  selectedProcess,
  onStart,
  onStop,
  onPause,
  onOpen,
  onExport,
}: TraceToolbarProps): React.JSX.Element {
  const { mode, paused, events, clear } = useTraceStore();
  const { autoScroll, setAutoScroll } = useSettingsStore();
  const active = mode === "tracing";
  const busy = mode === "starting" || mode === "stopping";

  return (
    <header
      className="col-span-2 flex h-[42px] items-center border-b border-line bg-[#111419] px-3"
      data-tauri-drag-region
    >
      <div className="flex min-w-[286px] items-baseline gap-2">
        <h1 className="m-0 text-[13px] font-semibold tracking-wide text-white">
          SysCall Explorer
        </h1>
        <span className="font-mono text-[9px] text-[#65707e]">v0.1.0</span>
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2 border-l border-line pl-3">
        <span className="text-[10px] uppercase tracking-wider text-muted">
          Process
        </span>
        <span className="max-w-[280px] truncate text-xs font-medium text-[#d4dae2]">
          {selectedProcess
            ? `${selectedProcess.name} · ${selectedProcess.pid}`
            : "None selected"}
        </span>
        <TraceState mode={mode} paused={paused} />
      </div>
      <nav className="flex items-center gap-1.5" aria-label="Trace actions">
        {!active ? (
          <button
            type="button"
            className="control border-[#315f44] bg-[#17241d] text-emerald-300"
            disabled={!selectedProcess || busy || mode === "imported"}
            onClick={onStart}
          >
            {mode === "starting" ? "Starting…" : "Start trace"}
          </button>
        ) : (
          <>
            <button type="button" className="control" onClick={onPause}>
              {paused ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              className="control border-[#6f3438] bg-[#261719] text-red-300"
              onClick={onStop}
            >
              Stop
            </button>
          </>
        )}
        {mode === "stopping" && (
          <button type="button" className="control" disabled>
            Stopping…
          </button>
        )}
        <span className="mx-1 h-5 w-px bg-line" />
        <label
          className="flex h-8 cursor-pointer items-center gap-1.5 px-1.5 text-[10px] text-muted"
          title="Keep the newest event visible"
        >
          <input
            type="checkbox"
            className="accent-accent"
            checked={autoScroll}
            onChange={(event) => setAutoScroll(event.target.checked)}
          />
          Auto-scroll
        </label>
        <button
          type="button"
          className="control"
          disabled={events.length === 0}
          onClick={clear}
        >
          Clear
        </button>
        <button
          type="button"
          className="control"
          disabled={active || busy}
          onClick={onOpen}
        >
          Open…
        </button>
        <button
          type="button"
          className="control"
          disabled={events.length === 0 || !selectedProcess}
          onClick={onExport}
        >
          Export…
        </button>
      </nav>
    </header>
  );
}

function TraceState({
  mode,
  paused,
}: {
  mode: string;
  paused: boolean;
}): React.JSX.Element {
  const active = mode === "tracing";
  const label = paused
    ? "Paused"
    : active
      ? "Tracing"
      : mode === "imported"
        ? "Session"
        : mode === "error"
          ? "Error"
          : mode === "ended"
            ? "Ended"
            : "Idle";
  return (
    <span className="ml-2 flex items-center gap-1.5 text-[10px] text-muted">
      <span
        className={`h-1.5 w-1.5 rounded-full ${paused ? "bg-amber-400" : active ? "bg-emerald-400" : mode === "error" ? "bg-red-400" : "bg-[#59616c]"}`}
      />
      {label}
    </span>
  );
}
