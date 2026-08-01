import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  type SyscallEvent,
  type TraceFilters,
} from "../../types/domain";
import { filterEvents, toggleCategory } from "./filterEvents";

const events: SyscallEvent[] = [
  {
    id: "1",
    sessionId: "s",
    pid: 10,
    threadId: 10,
    processName: "demo",
    timestamp: 1,
    duration: 0.001,
    syscallName: "openat",
    arguments: 'AT_FDCWD, "/tmp/a"',
    result: "3",
    errno: null,
    category: "file",
    rawLine: "openat /tmp/a",
  },
  {
    id: "2",
    sessionId: "s",
    pid: 10,
    threadId: 11,
    processName: "demo",
    timestamp: 2,
    duration: null,
    syscallName: "connect",
    arguments: "AF_INET, 127.0.0.1",
    result: "-1 ECONNREFUSED",
    errno: "ECONNREFUSED",
    category: "network",
    rawLine: "connect failed",
  },
];

const filters: TraceFilters = {
  categories: [...CATEGORIES],
  syscall: "",
  pid: "",
  text: "",
};

describe("filterEvents", () => {
  it("combines category, syscall, pid, and full-text filters", () => {
    expect(
      filterEvents(events, { ...filters, categories: ["network"] }),
    ).toEqual([events[1]]);
    expect(filterEvents(events, { ...filters, syscall: "OPEN" })).toEqual([
      events[0],
    ]);
    expect(filterEvents(events, { ...filters, pid: "11" })).toEqual([
      events[1],
    ]);
    expect(filterEvents(events, { ...filters, text: "connrefused" })).toEqual([
      events[1],
    ]);
  });

  it("toggles categories without mutating the prior selection", () => {
    const selected = ["file", "network"] as const;
    expect(toggleCategory([...selected], "file")).toEqual(["network"]);
    expect(selected).toEqual(["file", "network"]);
    expect(toggleCategory(["file"], "memory")).toEqual(["file", "memory"]);
  });
});
