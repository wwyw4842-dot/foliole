import type { VocabularyEntry } from "../../src/shared/types";

type LocalVisibility = Pick<VocabularyEntry, "removedAt">;

export const hidden: LocalVisibility = { removedAt: 1 };
export const visible: LocalVisibility = { removedAt: undefined };
// @ts-expect-error The optional timestamp is cleared with undefined.
export const invalidClear: LocalVisibility = { removedAt: null };
