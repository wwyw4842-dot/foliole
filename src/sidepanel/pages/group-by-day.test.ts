import { afterEach, describe, expect, it, vi } from "vitest";
import { groupByLocalDay } from "./group-by-day";

afterEach(() => vi.useRealTimers());

describe("local calendar groups", () => {
  it("preserves input order across interleaved days without labeling history as today", () => {
    const first = new Date(2026, 0, 1, 0, 0).getTime();
    const second = new Date(2026, 0, 2, 0, 0).getTime();
    vi.useFakeTimers().setSystemTime(second);
    const items = [first, second, first + 1000];
    const expected = [
      { day: new Date(first).toLocaleDateString(), entries: [first, first + 1000] },
      { day: new Date(second).toLocaleDateString(), entries: [second] },
    ];
    expect(groupByLocalDay(items, (ts) => ts)).toEqual(expected);
    expect(groupByLocalDay(items, (ts) => ts, true)).toEqual(expected.map((g, i) => ({
      ...g, day: (i === 0 ? "昨天 · " : "今天 · ") + g.day,
    })));
  });

  it.each([[2, 8], [10, 1]])("groups by midnight even when the local day has a clock change", (month, day) => {
    const start = new Date(2026, month, day).getTime();
    const end = new Date(2026, month, day + 1).getTime();
    expect(groupByLocalDay([start, end - 1, end], (ts) => ts).map((g) => g.entries))
      .toEqual([[start, end - 1], [end]]);
  });
});
