import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { db } from "../src/shared/storage/db";
import { getDailyStats } from "../src/shared/storage/activity";
afterEach(async () => {
  vi.useRealTimers();
  await db.delete();
});
it("fills missed local dates across a month boundary and keeps a streak across an idle today", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2025, 2, 3, 12));
  const day = (date: string, queries: number) => ({
    date,
    queries,
    vocabAdded: 0,
    reviews: 0,
    immersiveTriggers: 1,
  });
  await db.activity.bulkAdd([
    day("2025-03-02", 2),
    day("2025-03-01", 1),
    day("2025-02-27", 1),
    day("2024-01-01", 9),
  ]);
  const stats = await getDailyStats();
  expect(stats.today.date).toBe("2025-03-03");
  expect(stats.last7Days.map((x) => x.date)).toEqual([
    "2025-02-25",
    "2025-02-26",
    "2025-02-27",
    "2025-02-28",
    "2025-03-01",
    "2025-03-02",
    "2025-03-03",
  ]);
  expect(stats.last7Days.map((x) => x.queries)).toEqual([0, 0, 1, 0, 1, 2, 0]);
  expect(stats.streakDays).toBe(2);
  expect(stats.totals).toEqual({ queries: 13, vocab: 0, reviews: 0 });
});
