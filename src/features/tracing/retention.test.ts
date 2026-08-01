import { describe, expect, it } from "vitest";
import { appendRetained } from "./retention";

describe("appendRetained", () => {
  it("retains only the newest values and reports evictions", () => {
    expect(appendRetained([1, 2, 3], 4, 3)).toEqual({
      values: [2, 3, 4],
      evicted: 1,
    });
    expect(appendRetained([1], 2, 3)).toEqual({ values: [1, 2], evicted: 0 });
    expect(appendRetained([1], 2, 0)).toEqual({ values: [], evicted: 2 });
  });
});
