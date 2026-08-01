import { useEffect, useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useSettingsStore } from "../../app/settingsStore";
import { filterEvents } from "../filters/filterEvents";
import { useFilterStore } from "../filters/filterStore";
import { formatDuration, formatTimestamp } from "../../lib/format";
import type { EventCategory } from "../../types/domain";
import { useSelectionStore } from "./selectionStore";
import { useTraceStore } from "./traceStore";

const columns =
  "grid-cols-[96px_76px_82px_minmax(110px,0.55fr)_minmax(150px,0.8fr)_minmax(220px,1.45fr)_82px]";

const categoryText: Record<EventCategory, string> = {
  file: "text-sky-300",
  network: "text-emerald-300",
  process: "text-violet-300",
  memory: "text-amber-300",
  signal: "text-rose-300",
  time: "text-cyan-300",
  security: "text-orange-300",
  other: "text-slate-400",
};

export function EventTable(): React.JSX.Element {
  const events = useTraceStore((state) => state.events);
  const selectedEventId = useSelectionStore((state) => state.selectedEventId);
  const selectEvent = useSelectionStore((state) => state.selectEvent);
  const autoScroll = useSettingsStore((state) => state.autoScroll);
  const filters = useFilterStore(useShallow((state) => ({
    categories: state.categories,
    syscall: state.syscall,
    pid: state.pid,
    text: state.text,
  })));
  const filtered = useMemo(
    () => filterEvents(events, filters),
    [events, filters],
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 30,
    overscan: 16,
  });

  useEffect(() => {
    if (autoScroll && filtered.length > 0) {
      virtualizer.scrollToIndex(filtered.length - 1, { align: "end" });
    }
  }, [autoScroll, filtered.length, virtualizer]);

  return (
    <section
      className="flex min-h-0 flex-1 flex-col bg-canvas"
      aria-label="System call timeline"
    >
      <div
        className={`grid ${columns} h-7 shrink-0 items-center border-b border-line bg-[#111419] px-3 text-[10px] uppercase tracking-wider text-muted`}
      >
        <span>Time</span>
        <span>PID / TID</span>
        <span>Category</span>
        <span>Syscall</span>
        <span>Result</span>
        <span>Arguments</span>
        <span>Duration</span>
      </div>
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto"
        tabIndex={0}
      >
        {events.length === 0 ? (
          <TableEmpty />
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted">
            No events match the active filters.
          </div>
        ) : (
          <div
            className="relative w-full"
            style={{ height: `${virtualizer.getTotalSize()}px` }}
          >
            {virtualizer.getVirtualItems().map((row) => {
              const event = filtered[row.index];
              if (!event) return null;
              const selected = selectedEventId === event.id;
              const resultFailed = event.errno !== null;
              return (
                <div
                  key={event.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${event.syscallName} from PID ${event.threadId}`}
                  onClick={() => selectEvent(event.id)}
                  onKeyDown={(keyboardEvent) => {
                    if (
                      keyboardEvent.key === "Enter" ||
                      keyboardEvent.key === " "
                    ) {
                      keyboardEvent.preventDefault();
                      selectEvent(event.id);
                    }
                  }}
                  className={`absolute left-0 grid ${columns} h-[30px] w-full items-center border-b border-[#1d2127] px-3 font-mono text-[11px] ${
                    selected
                      ? "bg-[#1a3047]"
                      : row.index % 2 === 0
                        ? "bg-canvas hover:bg-raised"
                        : "bg-[#0f1115] hover:bg-raised"
                  }`}
                  style={{ transform: `translateY(${row.start}px)` }}
                >
                  <span className="truncate text-[#8993a1]">
                    {formatTimestamp(event.timestamp)}
                  </span>
                  <span className="truncate text-[#aeb5bf]">
                    {event.pid}
                    {event.threadId !== event.pid ? ` / ${event.threadId}` : ""}
                  </span>
                  <span
                    className={`truncate capitalize ${categoryText[event.category]}`}
                  >
                    {event.category}
                  </span>
                  <span className="truncate font-semibold text-[#dce2ea]">
                    {event.syscallName}
                  </span>
                  <span
                    className={`truncate ${resultFailed ? "text-red-300" : "text-[#b7c0ca]"}`}
                    title={event.result ?? ""}
                  >
                    {event.result ?? "—"}
                  </span>
                  <span
                    className="truncate pr-3 text-[#929ba8]"
                    title={event.arguments}
                  >
                    {event.arguments || "—"}
                  </span>
                  <span className="truncate text-right text-[#77818e]">
                    {formatDuration(event.duration)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function TableEmpty(): React.JSX.Element {
  const mode = useTraceStore((state) => state.mode);
  const message =
    mode === "tracing"
      ? "Waiting for system calls from the selected process…"
      : mode === "imported"
        ? "This session contains no events."
        : "Select a running process, then start tracing.";
  return (
    <div className="flex h-full min-h-48 items-center justify-center p-8 text-center">
      <div>
        <p className="m-0 text-sm text-[#c4cad2]">No trace events</p>
        <p className="mt-2 max-w-sm text-xs leading-relaxed text-muted">
          {message}
        </p>
      </div>
    </div>
  );
}
