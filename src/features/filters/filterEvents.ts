import type {
  EventCategory,
  SyscallEvent,
  TraceFilters,
} from "../../types/domain";
import { eventSearchText } from "../../lib/format";

export function filterEvents(
  events: SyscallEvent[],
  filters: TraceFilters,
): SyscallEvent[] {
  const syscall = filters.syscall.trim().toLocaleLowerCase();
  const text = filters.text.trim().toLocaleLowerCase();
  const pid = filters.pid.trim();
  const categories = new Set(filters.categories);

  return events.filter((event) => {
    if (!categories.has(event.category)) return false;
    if (syscall && !event.syscallName.toLocaleLowerCase().includes(syscall))
      return false;
    if (pid && String(event.pid) !== pid && String(event.threadId) !== pid)
      return false;
    return !text || eventSearchText(event).includes(text);
  });
}

export function toggleCategory(
  selected: EventCategory[],
  category: EventCategory,
): EventCategory[] {
  return selected.includes(category)
    ? selected.filter((value) => value !== category)
    : [...selected, category];
}
