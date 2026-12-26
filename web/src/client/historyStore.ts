import type { Project } from '../generated/contracts.ts';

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

const DATABASE = 'stellwerk-history',
  STORE = 'history',
  LIVE = 'current';

/** Every rack has its own history, so undo never leads from one version into another. The keys are the ones histories are kept under already. */
const keyOf = (rack: string | undefined) => (rack ? `/api/planning/versions/${rack}/project` : LIVE);

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('history database is blocked'));
  });
}

async function withStore<Result>(
  access: IDBTransactionMode,
  use: (store: IDBObjectStore) => IDBRequest<Result>,
): Promise<Result> {
  const database = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, access),
        request = use(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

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

/** What a desk keeps beside itself, by its own keys in the same store: its history and its journal. */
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
