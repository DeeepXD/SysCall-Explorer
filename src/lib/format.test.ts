import { describe, expect, it } from "vitest";
import { formatBytes, formatDuration } from "./format";

describe("event formatting", () => {
  it("formats byte counts and syscall durations", () => {
    expect(formatBytes(1024)).toBe("1.00 KiB");
    expect(formatBytes(12 * 1024 * 1024)).toBe("12.0 MiB");
    expect(formatDuration(0.000004)).toBe("4 µs");
    expect(formatDuration(0.025)).toBe("25.00 ms");
  });
});
