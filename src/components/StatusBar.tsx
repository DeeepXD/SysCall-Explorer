import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useSettingsStore } from "../app/settingsStore";
import { useFilterStore } from "../features/filters/filterStore";
import { filterEvents } from "../features/filters/filterEvents";
import { useTraceStore } from "../features/tracing/traceStore";

export function StatusBar(): React.JSX.Element {
  const { events, backendDropped, evicted, mode, paused } = useTraceStore();
  const eventRetention = useSettingsStore((state) => state.eventRetention);
  const filters = useFilterStore(useShallow((state) => ({
    categories: state.categories,
    syscall: state.syscall,
    pid: state.pid,
    text: state.text,
  })));
  const visible = useMemo(
    () => filterEvents(events, filters).length,
    [events, filters],
  );
  return (
    <footer className="col-span-2 flex h-6 items-center gap-4 border-t border-line bg-[#101318] px-3 font-mono text-[9px] text-muted">
      <span>Events {events.length.toLocaleString()}</span>
      <span>Visible {visible.toLocaleString()}</span>
      <span>
        Dropped/suppressed {(backendDropped + evicted).toLocaleString()}
      </span>
      <span>Retention {eventRetention.toLocaleString()}</span>
      <span className="ml-auto">
        {paused
          ? "Delivery paused; tracee continues running"
          : statusText(mode)}
      </span>
    </footer>
  );
}

function statusText(mode: string): string {
  if (mode === "tracing") return "Live · strace backend";
  if (mode === "imported") return "Read-only imported session";
  if (mode === "ended") return "Trace ended";
  return "Local only · no telemetry";
}
