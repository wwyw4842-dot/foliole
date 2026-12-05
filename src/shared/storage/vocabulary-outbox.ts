import { db } from "./db";
import { ulid } from "../ulid";
import type { VocabularyEntry } from "../types";

// Called inside the same transaction as the local vocabulary change.
export async function queueVocabularyCapture(
  record: VocabularyEntry & { id: number },
  capturedAt = record.addedAt
): Promise<void> {
  const eventId = ulid();
  await db.syncOutbox.add({
    eventId,
    vocabularyId: record.id,
    kind: "capture",
    payload: {
      eventId,
      word: record.word,
      translation: record.translation,
      phonetic: record.phonetic || "",
      context: record.context || "",
      url: record.url ?? null,
      pageTitle: record.pageTitle ?? null,
      domain: record.domain ?? null,
      addedAt: new Date(capturedAt).toISOString(),
      ...(record.expressionId ? { expressionId: record.expressionId } : {}),
    },
  });
}

export async function ensureVocabularyCapture(
  entry: VocabularyEntry & { id: number }
): Promise<void> {
  if (entry.expressionId) return;
  const pending = await db.syncOutbox.where("vocabularyId").equals(entry.id).toArray();
  if (!pending.some((event) => event.kind === "capture")) await queueVocabularyCapture(entry);
}
