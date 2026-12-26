import { operationsOver, type PictureAddress, type RackState } from '../../generated/contracts.ts';
import { browserKeeping } from '../keeping.ts';
import { modulePictures } from '../pictures.ts';
import type { AppBackend } from '../index.ts';
import { workerClient } from './client.ts';
import { keptPicture, picturePaths } from './storage.ts';

/**
 * The browser mode: no server. The shipped library and the first rack are plain files, the rules run in a worker, and
 * what the user saves stays in this browser.
 */
export function browserBackend(base: URL): AppBackend {
  const own = new Map<string, PictureAddress>();
  const pictures = modulePictures(base.href, path => own.get(path));
  // Asked for at once and awaited by whoever needs them, so that the app is on the screen meanwhile.
  const drawn = pictures.ready(fetch);
  drawn.catch(() => undefined);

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
    const [, answer] = await Promise.all([
      drawn,
      worker.ask(name, request),
      name === 'loadGear' ? pictures.gearReady(fetch) : undefined,
    ]);
    if (answer && typeof answer === 'object' && ('project' in answer || 'path' in answer)) await findOwn();
    if (!warmed && name === 'loadRack') {
      warmed = true;
      const { instances } = (answer as RackState).project;
      setTimeout(worker.warm, 2000, [...new Set(instances.map(({ definitionId }) => definitionId))]);
    }
    return answer;
  });
  const { writePage: _, revealPage: __, ...here } = operations;

  return {
    ...here,
    keeping: browserKeeping(),
    picture: pictures.of,
  };
}
