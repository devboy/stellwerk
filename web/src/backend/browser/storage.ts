/** What this browser keeps for the user, in IndexedDB: the core's records, pictures of their own, and last answers. */
import type { Storage } from './server.ts';
import { transaction, type Database } from '../local/database.ts';
import { SITE_DATABASE } from '../local/names.ts';

const DATABASE: Database = {
  name: SITE_DATABASE,
  version: 2,
  stores: ['records', 'pictures', 'answers'],
  blocked: 'the database is held by an older window',
};
/** As the server makes display copies (panelimage.DisplayHeight). */
const DISPLAY_HEIGHT = 1024;

export type KeptPicture = { full: Blob; display: Blob };

const read = <Result>(store: string, key: IDBValidKey) =>
  transaction<Result | undefined>(DATABASE, [store], 'readonly', at => at(store).get(key));
const keys = async (store: string) =>
  (await transaction<IDBValidKey[]>(DATABASE, [store], 'readonly', at => at(store).getAllKeys())) as string[];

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
    await transaction(DATABASE, DATABASE.stores, 'readwrite', at => {
      for (const [name, value] of Object.entries(records)) at('records').put(value, name);
      for (const [path, picture] of made) at('pictures').put(picture, path);
      if (forget) at('answers').clear();
      for (const [key, answer] of Object.entries(answers)) at('answers').put(answer, key);
    });
  },
};
