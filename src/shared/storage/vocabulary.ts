import { db } from "./db";
import { ulid } from "../ulid";
import type { VocabularyEntry, ReviewRating } from "../types";
export { syncVocabularyWithFolio } from "./vocabulary-sync";

import { queueVocabularyCapture, ensureVocabularyCapture } from "./vocabulary-outbox";
export { queueVocabularyCapture, ensureVocabularyCapture } from "./vocabulary-outbox";

export async function addVocabulary(
  entry: Partial<VocabularyEntry> & { word: string; translation: string }
): Promise<VocabularyEntry> {
  return db.transaction("rw", db.vocabulary, db.syncOutbox, async () => {
    const word = entry.word.trim();
    const existing = await db.vocabulary.where("word").equalsIgnoreCase(word).first();
    const now = Date.now();
    if (existing?.id) await ensureVocabularyCapture({ ...existing, id: existing.id });
    const record: VocabularyEntry = {
      ...(existing || {
        addedAt: now,
        nextReviewAt: now,
        easeFactor: 2.5,
        interval: 0,
        reps: 0,
        lapses: 0,
      }),
      word,
      translation: entry.translation.trim(),
      context: entry.context?.trim() ?? existing?.context ?? "",
      phonetic: entry.phonetic ?? existing?.phonetic ?? "",
      examples: entry.examples ?? existing?.examples,
      tags: entry.tags ?? existing?.tags ?? [],
      url: entry.url ?? null,
      pageTitle: entry.pageTitle ?? null,
      domain: entry.domain ?? null,
      removedAt: undefined,
      synced: false,
    };
    const id = (await db.vocabulary.put(record)) as number;
    await queueVocabularyCapture({ ...record, id }, now);
    return { ...record, id };
  });
}

export async function listVocabulary(
  options: { due?: boolean; limit?: number } = {}
): Promise<VocabularyEntry[]> {
  const limit = options.limit ?? 500;
  if (options.due) {
    return db.vocabulary
      .filter(
        (entry) =>
          !entry.removedAt &&
          !entry.pendingReview &&
          (!entry.review || entry.nextReviewAt <= Date.now())
      )
      .limit(limit)
      .toArray();
  }
  const recent = () => db.vocabulary.orderBy("addedAt").reverse();
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 0xffffffff) {
    return recent().filter((entry) => !entry.removedAt).limit(limit).toArray();
  }
  return db.transaction("r", db.vocabulary, async () => {
    // A plain indexed limit uses IndexedDB bulk reads on modern Chromium.
    const first = await recent().limit(limit).toArray();
    const visible = first.filter((entry) => !entry.removedAt);
    if (first.length < limit || visible.length === limit) return visible;
    const rest = await recent().offset(limit).filter((entry) => !entry.removedAt)
      .limit(limit - visible.length).toArray();
    return visible.concat(rest);
  });
}

export async function removeVocabulary(id: number): Promise<void> {
  // Keep the mapping and pending evidence; this hides the card only in Foliole.
  await db.vocabulary.update(id, { removedAt: Date.now() });
}

export async function updateVocabulary(
  id: number,
  patch: Partial<VocabularyEntry>
): Promise<VocabularyEntry> {
  return db.transaction("rw", db.vocabulary, db.syncOutbox, async () => {
    const entry = await db.vocabulary.get(id);
    if (!entry) throw new Error("Vocabulary entry not found");
    if (patch.word !== undefined && patch.word.trim().toLowerCase() !== entry.word.toLowerCase()) {
      throw new Error("如需更换单词，请从本机移除后重新添加；Folio 的原学习记录会保留。");
    }
    const sharedFieldsChanged = ["word", "translation", "context", "phonetic"].some(
      (key) => key in patch
    );
    const merged = { ...entry, ...patch, id, synced: sharedFieldsChanged ? false : entry.synced };
    await db.vocabulary.put(merged);
    if (sharedFieldsChanged) {
      await ensureVocabularyCapture({ ...entry, id });
      await queueVocabularyCapture(merged, Date.now());
    }
    return merged;
  });
}

export async function reviewVocabulary(
  id: number,
  rating: ReviewRating
): Promise<VocabularyEntry> {
  const reviewedAt = new Date(Date.now()).toISOString();
  return db.transaction("rw", db.vocabulary, db.syncOutbox, async () => {
    const entry = await db.vocabulary.get(id);
    if (!entry || entry.removedAt) throw new Error("Vocabulary entry not found");
    await ensureVocabularyCapture({ ...entry, id });
    const eventId = ulid();
    await db.syncOutbox.add({
      eventId,
      vocabularyId: id,
      kind: "review",
      payload: {
        eventId,
        ...(entry.expressionId ? { expressionId: entry.expressionId } : {}),
        rating,
        reviewedAt,
      },
    });
    const updated = { ...entry, pendingReview: true, synced: false };
    await db.vocabulary.put(updated);
    return updated;
  });
}
