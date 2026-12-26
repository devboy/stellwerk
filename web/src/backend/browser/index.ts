import { operationsOver, type PictureAddress } from '../../generated/contracts.ts';
import { drawnFaces } from '../drawnFaces.ts';
import { BackendError } from '../errors.ts';
import { browserKeeping } from '../keeping.ts';
import type { AppBackend } from '../index.ts';
import { workerClient } from './client.ts';
import { keptPicture, picturePaths } from './storage.ts';

/**
 * The browser mode: no server. The shipped library and the first rack are plain files, the rules run in a worker, and
 * what the user saves stays in this browser.
 */
export function browserBackend(base: URL): AppBackend {
  // Asked for at once and awaited by whoever needs them, so that the app is on the screen meanwhile.
  let shipped: Record<string, PictureAddress> = {};
  const drawn = drawnFaces(base.href);
  const photos = fetch(new URL('data/pictures.json', base)).then(async response => {
    if (!response.ok)
      throw new BackendError({ kind: 'storage', error: 'The pictures could not be loaded. Reload to try again.' });
    shipped = (await response.json()) as Record<string, PictureAddress>;
  });
  // The views ask for pictures at once, so photos and drawn faces are known before the first rack is handed out.
  const site = Promise.all([photos, drawn.ready(fetch)]);
  site.catch(() => undefined);

  const own = new Map<string, PictureAddress>();
  /** The user's pictures are in the database; views need their addresses at once. */
  const findOwn = async () => {
    for (const path of await picturePaths()) {
      if (own.has(path)) continue;
      const picture = await keptPicture(path);
      if (picture)
        own.set(path, { full: URL.createObjectURL(picture.full), display: URL.createObjectURL(picture.display) });
    }
  };

  const worker = workerClient(base);
  let warmed = false;
  const operations = operationsOver(async (name, request) => {
    const [, answer] = await Promise.all([site, worker.ask(name, request)]);
    if (answer && typeof answer === 'object' && ('project' in answer || 'path' in answer)) await findOwn();
    if (!warmed && name === 'loadRack') {
      warmed = true;
      setTimeout(worker.warm, 2000);
    }
    return answer;
  });
  const { writePage: _, revealPage: __, ...here } = operations;

  return {
    ...here,
    keeping: browserKeeping(),
    picture(module) {
      for (const path of [module.panelAsset?.path, module.drawing?.path]) {
        const found = path ? own.get(path) : undefined;
        if (found) return found;
        const site = path ? shipped[path] : undefined;
        if (site) return { full: new URL(site.full, base).href, display: new URL(site.display, base).href };
      }
      return drawn.of(module);
    },
  };
}
