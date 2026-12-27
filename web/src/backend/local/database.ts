/** The IndexedDB databases this browser keeps: opened at their version, and used one transaction at a time. */

/** A database as the browser keeps it. */
export type Database = {
  name: string;
  version: number;
  /** The stores it holds. Those missing when it opens are created; the others are left as they are. */
  stores: readonly string[];
  /** What is said when the database cannot open because a window holds it at an older version. */
  blocked: string;
};

/** The store a transaction works on: by its name. */
export type StoreAt = (name: string) => IDBObjectStore;

function open(database: Database): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database.name, database.version);
    request.onupgradeneeded = () => {
      for (const store of database.stores)
        if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error(database.blocked));
  });
}

/**
 * Opens the database, runs one transaction over the stores it names, and closes the database again, also when the
 * transaction fails. The result is that of the request the transaction made, if it made one.
 */
export async function transaction<Result>(
  database: Database,
  stores: readonly string[],
  access: IDBTransactionMode,
  use: (at: StoreAt) => IDBRequest<Result> | void,
): Promise<Result> {
  const opened = await open(database);
  try {
    return await new Promise((resolve, reject) => {
      const running = opened.transaction(stores, access),
        request = use(name => running.objectStore(name));
      running.oncomplete = () => resolve(request?.result as Result);
      running.onerror = running.onabort = () => reject(running.error);
    });
  } finally {
    opened.close();
  }
}
