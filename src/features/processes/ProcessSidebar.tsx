import { useMemo } from "react";
import { formatBytes } from "../../lib/format";
import { useTraceStore } from "../tracing/traceStore";
import { useProcessStore } from "./processStore";

export function ProcessSidebar(): React.JSX.Element {
  const { processes, selectedPid, search, loading, error, select, setSearch } =
    useProcessStore();
  const { mode, session, reset: resetTrace } = useTraceStore();
  const locked = ["starting", "tracing", "stopping"].includes(mode);
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filtered = useMemo(
    () =>
      processes.filter(
        (process) =>
          !normalizedSearch ||
          process.name.toLocaleLowerCase().includes(normalizedSearch) ||
          String(process.pid).includes(normalizedSearch),
      ),
    [normalizedSearch, processes],
  );
  const selectedProcess =
    processes.find((process) => process.pid === selectedPid) ??
    session?.process;

  return (
    <aside
      className="flex min-h-0 flex-col border-r border-line bg-panel"
      aria-label="Running processes"
    >
      <div className="border-b border-line p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="section-label">Processes</span>
          <span className="font-mono text-[10px] text-muted">
            {processes.length}
          </span>
        </div>
        <input
          className="field w-full"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name or PID"
          aria-label="Search processes"
        />
      </div>

      <div className="grid grid-cols-[48px_minmax(0,1fr)_42px_54px] border-b border-line px-3 py-1.5 text-[10px] uppercase tracking-wider text-muted">
        <span>PID</span>
        <span>Name</span>
        <span className="text-right">CPU</span>
        <span className="text-right">Mem</span>
      </div>
      <div
        className="min-h-0 flex-1 overflow-auto"
        role="listbox"
        aria-label="Process list"
      >
        {loading && <SidebarMessage>Reading /proc…</SidebarMessage>}
        {!loading && error && (
          <SidebarMessage tone="error">{error}</SidebarMessage>
        )}
        {!loading && !error && filtered.length === 0 && (
          <SidebarMessage>No matching running processes.</SidebarMessage>
        )}
        {filtered.map((process) => {
          const selected =
            process.pid === selectedPid ||
            (locked && process.pid === session?.process.pid);
          return (
            <button
              type="button"
              key={process.pid}
              role="option"
              aria-selected={selected}
              disabled={locked && process.pid !== session?.process.pid}
              onClick={() => {
                if (session && session.process.pid !== process.pid)
                  resetTrace();
                select(process.pid);
              }}
              title={
                process.commandLine ?? process.executablePath ?? process.name
              }
              className={`grid h-[43px] w-full grid-cols-[48px_minmax(0,1fr)_42px_54px] items-center border-b border-[#20242b] px-3 text-left text-xs transition-colors disabled:opacity-45 ${
                selected
                  ? "bg-[#1c2938] text-white"
                  : "text-[#c8cdd5] hover:bg-raised"
              }`}
            >
              <span className="font-mono text-[11px] text-muted">
                {process.pid}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {process.name}
                </span>
                <span className="block truncate text-[10px] text-[#717a87]">
                  {process.user ?? "unknown user"} · {process.status}
                </span>
              </span>
              <span className="text-right font-mono text-[10px] text-muted">
                {process.cpuUsage.toFixed(1)}%
              </span>
              <span className="text-right font-mono text-[10px] text-muted">
                {formatBytes(process.memoryBytes).replace(" ", "")}
              </span>
            </button>
          );
        })}
      </div>
      {selectedProcess && (
        <div className="border-t border-line p-3 text-[10px] leading-relaxed text-muted">
          <div
            className="truncate text-[#aeb6c1]"
            title={
              selectedProcess.executablePath ?? "Executable path unavailable"
            }
          >
            {selectedProcess.executablePath ?? "Executable path unavailable"}
          </div>
          <div
            className="mt-1 truncate"
            title={selectedProcess.commandLine ?? "Command line unavailable"}
          >
            {selectedProcess.commandLine ?? "Command line unavailable"}
          </div>
          {!locked && (
            <div className="mt-1 text-[#697381]">
              CPU is sampled between refreshes.
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

function SidebarMessage({
  children,
  tone = "normal",
}: {
  children: React.ReactNode;
  tone?: "normal" | "error";
}): React.JSX.Element {
  return (
    <div
      className={`p-4 text-xs leading-relaxed ${tone === "error" ? "text-red-300" : "text-muted"}`}
    >
      {children}
    </div>
  );
}
