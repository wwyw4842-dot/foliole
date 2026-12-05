import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "../src/shared/storage/db";
import { listVocabulary, syncVocabularyWithFolio } from "../src/shared/storage/vocabulary";
import { MessageRouter } from "../src/shared/messaging";
import { registerVocabularyHandlers } from "../src/background/handlers/vocabulary";
import type { VocabularyEntry } from "../src/shared/types";

beforeEach(async () => {
  await db.delete();
  await db.open();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const row = (id: number): VocabularyEntry => ({
  id,
  word: "word" + id,
  translation: "meaning" + id,
  addedAt: Math.floor(id / 8),
  nextReviewAt: 0,
  easeFactor: 2.5,
  interval: 0,
  reps: 0,
  lapses: 0,
  context: "Private sentence " + id,
});

it("preserves reverse-index order, tie breaking and limits across hidden and visible rows", async () => {
  await db.vocabulary.bulkAdd(
    Array.from({ length: 620 }, (_, i) => ({
      ...row(i + 1),
      ...(i % 3 === 0 ? { removedAt: 1000 } : {}),
    }))
  );
  for (const limit of [0, 1, 4, 100, 500, 700]) {
    const expected = await db.vocabulary
      .orderBy("addedAt")
      .reverse()
      .filter((x) => !x.removedAt)
      .limit(limit)
      .toArray();
    expect(await listVocabulary({ limit })).toEqual(expected);
  }
});

it("membership preserves the 500-visible-item window; highlighter messages contain only word and translation", async () => {
  await db.vocabulary.bulkAdd(
    Array.from({ length: 520 }, (_, i) => ({ ...row(i + 1), addedAt: i + 1 }))
  );
  await db.vocabulary.update(500, { word: "  MiXeD " });
  await db.vocabulary.update(519, { removedAt: 123 });
  const listen = vi.fn();
  vi.stubGlobal("chrome", {
    alarms: { create: vi.fn(), onAlarm: { addListener: vi.fn() } },
    runtime: { onStartup: { addListener: vi.fn() }, onMessage: { addListener: listen } },
  });
  const router = new MessageRouter();
  registerVocabularyHandlers(router);
  router.attach();
  const call = (type: string, payload?: object) =>
    new Promise<{ ok: boolean; data?: unknown }>((res) =>
      listen.mock.calls[0][0]({ type, payload }, {}, res)
    );
  for (const [word, answer] of [
    ["mixed", true],
    [" word1 ", false],
    ["word519", false],
    ["word20", true],
  ] as const) {
    expect(await call("vocabulary:isSaved", { word })).toEqual({ ok: true, data: answer });
  }
  expect((await call("vocabulary:isSaved", { word: 2 })).ok).toBe(false);
  const words = (await call("vocabulary:highlights")).data;
  expect(words).toEqual(
    (await listVocabulary({ limit: 5000 })).map(({ word, translation }) => ({ word, translation }))
  );
});

it("settled pulls skip unchanged rows; an earlier word rebind cannot leave stale identity shortcuts", async () => {
  let items = Array.from({ length: 20 }, (_, i) => {
    const at = "2026-10-01T12:00:00.000Z";
    return {
      expressionId: "id-" + i,
      word: "word-" + i,
      translation: "tr-" + i,
      phonetic: "",
      context: "sentence " + i,
      url: null,
      pageTitle: null,
      domain: null,
      savedAt: at,
      review: {
        algorithm: "fsrs-6",
        dueAt: at,
        intervalDays: 3,
        reviewCount: 2,
        lapseCount: 1,
        masteryState: "learning",
        updatedAt: at,
      },
    };
  });
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        JSON.stringify({
          protocolVersion: 1,
          libraryId: "fixture",
          environment: "production",
          algorithm: "fsrs-6",
          desiredRetention: 0.9,
          items,
        })
      )
  );
  expect((await syncVocabularyWithFolio()).success).toBe(true);
  const first = await db.vocabulary.toArray();
  const put = vi.spyOn(db.vocabulary, "put");
  expect(await syncVocabularyWithFolio()).toMatchObject({ success: true, pulled: 20, pushed: 0 });
  expect(put).not.toHaveBeenCalled();
  expect(await db.vocabulary.toArray()).toEqual(first);
  items = [{ ...items[0], expressionId: "new-id" }, { ...items[0], word: "renamed" }, items[1]];
  expect((await syncVocabularyWithFolio()).success).toBe(true);
  expect(await db.vocabulary.where("expressionId").equals("new-id").first()).toMatchObject({
    id: first[0].id,
    word: "word-0",
  });
  expect(await db.vocabulary.where("expressionId").equals("id-0").first()).toMatchObject({
    word: "renamed",
  });
});
