import { formatDuration, formatTimestamp } from "../../lib/format";
import { useSelectionStore } from "./selectionStore";
import { useTraceStore } from "./traceStore";

export function EventDetails(): React.JSX.Element {
  const selectedEventId = useSelectionStore((state) => state.selectedEventId);
  const event = useTraceStore((state) =>
    state.events.find((candidate) => candidate.id === selectedEventId),
  );

  return (
    <section
      className="min-h-0 border-t border-line bg-panel"
      aria-label="Selected event details"
    >
      <div className="flex h-8 items-center border-b border-line px-3">
        <span className="section-label">Event details</span>
        {event && (
          <span className="ml-3 font-mono text-[10px] text-muted">
            {event.id}
          </span>
        )}
      </div>
      {!event ? (
        <div className="flex h-[calc(100%-2rem)] items-center justify-center text-xs text-muted">
          Select an event to inspect its complete arguments and raw trace line.
        </div>
      ) : (
        <div className="grid h-[calc(100%-2rem)] grid-cols-[minmax(270px,0.7fr)_minmax(0,1.3fr)] overflow-hidden">
          <dl className="m-0 grid grid-cols-[88px_1fr] content-start gap-x-3 gap-y-2 overflow-auto border-r border-line p-3 text-xs">
            <Detail label="Syscall" value={event.syscallName} strong />
            <Detail label="Category" value={event.category} />
            <Detail
              label="Process"
              value={`${event.processName} (${event.pid})`}
            />
            <Detail label="Thread" value={String(event.threadId)} mono />
            <Detail
              label="Time"
              value={formatTimestamp(event.timestamp)}
              mono
            />
            <Detail
              label="Duration"
              value={formatDuration(event.duration)}
              mono
            />
            <Detail
              label="Result"
              value={event.result ?? "—"}
              mono
              error={event.errno !== null}
            />
            <Detail
              label="Errno"
              value={event.errno ?? "—"}
              mono
              error={event.errno !== null}
            />
          </dl>
          <div className="grid min-h-0 grid-rows-2">
            <DetailText label="Arguments" value={event.arguments || "—"} />
            <DetailText label="Raw strace output" value={event.rawLine} />
          </div>
        </div>
      )}
    </section>
  );
}

function Detail({
  label,
  value,
  mono,
  strong,
  error,
}: {
  label: string;
  value: string;
  mono?: boolean;
  strong?: boolean;
  error?: boolean;
}): React.JSX.Element {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd
        className={`m-0 min-w-0 truncate ${mono ? "font-mono text-[11px]" : ""} ${strong ? "font-semibold text-white" : ""} ${error ? "text-red-300" : ""}`}
        title={value}
      >
        {value}
      </dd>
    </>
  );
}

function DetailText({
  label,
  value,
}: {
  label: string;
  value: string;
}): React.JSX.Element {
  return (
    <div className="min-h-0 overflow-auto border-b border-line p-3">
      <div className="section-label mb-2">{label}</div>
      <pre className="m-0 whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[#c9d0da]">
        {value}
      </pre>
    </div>
  );
}
