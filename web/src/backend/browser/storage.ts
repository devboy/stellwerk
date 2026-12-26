/** What this browser keeps for the user, in IndexedDB: the core's records, pictures of their own, and last answers. */
import type { Storage } from './server.ts';

const DATABASE = 'stellwerk',
  VERSION = 2,
  STORES = ['records', 'pictures', 'answers'] as const;
/** As the server makes display copies (panelimage.DisplayHeight). */
const DISPLAY_HEIGHT = 1024;

export type KeptPicture = { full: Blob; display: Blob };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      for (const store of STORES)
        if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('the database is held by an older window'));
  });
}

async function transaction<Result>(
  stores: readonly string[],
  access: IDBTransactionMode,
  use: (store: (name: string) => IDBObjectStore) => IDBRequest<Result> | void,
): Promise<Result> {
  const database = await open();
  try {
    return await new Promise((resolve, reject) => {
      const running = database.transaction(stores, access),
        request = use(name => running.objectStore(name));
      running.oncomplete = () => resolve(request?.result as Result);
      running.onerror = running.onabort = () => reject(running.error);
    });
  } finally {
    database.close();
  }
}

const read = <Result>(store: string, key: IDBValidKey) =>
  transaction<Result | undefined>([store], 'readonly', at => at(store).get(key));
const keys = async (store: string) =>
  (await transaction<IDBValidKey[]>([store], 'readonly', at => at(store).getAllKeys())) as string[];

/** The paths of the pictures there are, and one of them. */
export const picturePaths = () => keys('pictures');
export const keptPicture = (path: string) => read<KeptPicture>('pictures', path);

/** A copy for the screen, sharp enough for a whole panel; a picture that small already is its own copy. */
async function displayCopy(full: Blob): Promise<Blob> {
  const image = await createImageBitmap(full);
  try {
    if (image.height <= DISPLAY_HEIGHT) return full;
    const canvas = new OffscreenCanvas(
        Math.max(1, Math.round((image.width * DISPLAY_HEIGHT) / image.height)),
        DISPLAY_HEIGHT,
      ),
      context = canvas.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
  } finally {
    image.close();
  }
}

export const indexedStorage: Storage = {
  record: name => read<string>('records', name),
  names: () => keys('records'),
  async picture(path) {
    const kept = await keptPicture(path);
    return kept && new Uint8Array(await kept.full.arrayBuffer());
  },
  answer: key => read('answers', key),
  async commit({ records, pictures, forget, answers }) {
    // Made before the transaction, which ends as soon as something else is waited for.
    const made = await Promise.all(
      Object.entries(pictures).map(async ([path, data]) => {
        const full = new Blob([data], { type: 'image/png' });
        return [path, { full, display: await displayCopy(full) } satisfies KeptPicture] as const;
      }),
    );
    await transaction(STORES, 'readwrite', at => {
      for (const [name, value] of Object.entries(records))
        if (value === null) at('records').delete(name);
        else at('records').put(value, name);
      for (const [path, picture] of made) at('pictures').put(picture, path);
      if (forget) at('answers').clear();
      for (const [key, answer] of Object.entries(answers)) at('answers').put(answer, key);
    });
  },
};
