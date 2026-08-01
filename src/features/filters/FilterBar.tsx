import { CATEGORIES, type EventCategory } from "../../types/domain";
import { useFilterStore } from "./filterStore";

const categoryColors: Record<EventCategory, string> = {
  file: "border-sky-800 text-sky-300",
  network: "border-emerald-800 text-emerald-300",
  process: "border-violet-800 text-violet-300",
  memory: "border-amber-800 text-amber-300",
  signal: "border-rose-800 text-rose-300",
  time: "border-cyan-800 text-cyan-300",
  security: "border-orange-800 text-orange-300",
  other: "border-slate-700 text-slate-300",
};

export function FilterBar(): React.JSX.Element {
  const {
    categories,
    syscall,
    pid,
    text,
    setSyscall,
    setPid,
    setText,
    toggleCategory,
    reset,
  } = useFilterStore();

  return (
    <section
      className="flex min-h-[46px] flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2"
      aria-label="Trace filters"
    >
      <input
        id="global-search"
        className="field min-w-[170px] flex-1"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Search arguments, results, raw lines"
        aria-label="Search trace events"
      />
      <input
        className="field w-32"
        value={syscall}
        onChange={(event) => setSyscall(event.target.value)}
        placeholder="Syscall"
        aria-label="Filter by syscall name"
      />
      <input
        className="field w-20 font-mono"
        inputMode="numeric"
        value={pid}
        onChange={(event) => setPid(event.target.value.replace(/\D/g, ""))}
        placeholder="PID/TID"
        aria-label="Filter by process or thread ID"
      />
      <div className="flex items-center gap-1" aria-label="Event categories">
        {CATEGORIES.map((category) => {
          const active = categories.includes(category);
          return (
            <button
              key={category}
              type="button"
              aria-pressed={active}
              onClick={() => toggleCategory(category)}
              className={`h-6 border px-1.5 text-[10px] capitalize ${categoryColors[category]} ${
                active ? "bg-raised" : "border-line bg-transparent opacity-35"
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="h-7 px-2 text-[10px] text-muted hover:text-ink"
        onClick={reset}
      >
        Reset
      </button>
    </section>
  );
}
