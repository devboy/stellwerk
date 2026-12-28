import type { Project } from '../generated/contracts.ts';
import { transaction, type Database } from '../backend/local/database.ts';
import { HISTORY_DATABASE } from '../backend/local/names.ts';

/** Undo and redo steps that belong to one saved state of the project, identified by the server's hash of it. */
export type KeptHistory = {
  etag: string;
  project: Project;
  past: Project[];
  future: Project[];
  /** By the state undo or redo goes to: what that step is called, and what a file brought with it. Older histories lack them. */
  titles?: Map<Project, string>;
  arrived?: Map<Project, readonly string[]>;
};

const DATABASE: Database = {
  name: HISTORY_DATABASE,
  version: 1,
  stores: ['history'],
  blocked: 'history database is blocked',
};
const STORE = 'history',
  LIVE = 'current';

/** Every rack has its own history, so undo never leads from one version into another. The keys are the ones histories are kept under already. */
const keyOf = (rack: string | undefined) => (rack ? `/api/planning/versions/${rack}/project` : LIVE);

const withStore = <Result>(access: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<Result>) =>
  transaction(DATABASE, [STORE], access, at => use(at(STORE)));

/** Keeps the history across reloads. The steps share almost all of their data, which the browser stores only once. */
export async function keepHistory(rack: string | undefined, history: KeptHistory): Promise<void> {
  try {
    await withStore('readwrite', store => store.put(history, keyOf(rack)));
  } catch (error) {
    console.warn('Undo history was not kept.', error);
  }
}

/** The kept history. It applies only if its hash is still the one of the saved project. */
export async function readHistory(rack: string | undefined): Promise<KeptHistory | null> {
  try {
    return (await withStore<KeptHistory | undefined>('readonly', store => store.get(keyOf(rack)))) ?? null;
  } catch {
    return null;
  }
}

/** What is kept beside racks' own histories, by its own keys in the same store: the history of a desk and the steps. */
export async function keepDeskRecord(key: string, record: unknown): Promise<void> {
  try {
    await withStore('readwrite', store => store.put(record, key));
  } catch (error) {
    console.warn('Undo history of the desk was not kept.', error);
  }
}

export async function readDeskRecord<Kept>(key: string): Promise<Kept | null> {
  try {
    return (await withStore<Kept | undefined>('readonly', store => store.get(key))) ?? null;
  } catch {
    return null;
  }
}

/** All records whose key begins like this, by the rest of it, or null if they cannot be read. */
export async function readDeskRecords<Kept>(prefix: string): Promise<ReadonlyMap<string, Kept> | null> {
  try {
    const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
    let keys!: IDBRequest<IDBValidKey[]>, records!: IDBRequest<Kept[]>;
    await transaction(DATABASE, [STORE], 'readonly', at => {
      keys = at(STORE).getAllKeys(range);
      records = at(STORE).getAll(range);
    });
    return new Map(keys.result.map((key, index) => [String(key).slice(prefix.length), records.result[index]!]));
  } catch {
    return null;
  }
}
