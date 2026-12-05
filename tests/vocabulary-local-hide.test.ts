import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, expect, it, vi } from 'vitest';
import { db } from '../src/shared/storage/db';
import { addVocabulary, removeVocabulary } from '../src/shared/storage/vocabulary';

afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

it('changes local visibility without an unprotected read before the write', async () => {
  const { id } = await addVocabulary({ word: 'tact', translation: '分寸' });
  const table = db.vocabulary;
  // A read inside the same rw transaction is also safe.
  const get = table.get.bind(table);
  const readGuard = vi.spyOn(table, 'get').mockImplementation((key) => {
    expect(Dexie.currentTransaction?.mode).toBe('readwrite');
    return get(key);
  });
  const events = await db.syncOutbox.toArray();
  await removeVocabulary(id!);
  readGuard.mockRestore();
  expect((await table.get(id!))?.removedAt).toEqual(expect.any(Number));
  expect(await db.syncOutbox.toArray()).toEqual(events);
});
