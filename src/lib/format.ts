import type { SyscallEvent } from "../types/domain";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let value = bytes / 1024;
  let unit = units[0];
  for (let index = 1; index < units.length && value >= 1024; index += 1) {
    value /= 1024;
    unit = units[index];
  }
  return `${value.toFixed(value >= 10 ? 1 : 2)} ${unit}`;
}

export function formatTimestamp(timestamp: number | null): string {
  if (timestamp === null) return "—";
  const date = new Date(timestamp * 1000);
  return `${date.toLocaleTimeString([], { hour12: false })}.${String(date.getMilliseconds()).padStart(3, "0")}`;
}

export function formatDuration(duration: number | null): string {
  if (duration === null) return "—";
  if (duration < 0.001) return `${Math.round(duration * 1_000_000)} µs`;
  if (duration < 1) return `${(duration * 1000).toFixed(2)} ms`;
  return `${duration.toFixed(3)} s`;
}

export function eventSearchText(event: SyscallEvent): string {
  return [
    event.syscallName,
    event.arguments,
    event.result,
    event.errno,
    event.processName,
    event.rawLine,
  ]
    .filter((value): value is string => Boolean(value))
    .join(" ")
    .toLocaleLowerCase();
}
