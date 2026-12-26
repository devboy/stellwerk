import type { Definition, PictureAddress } from '../generated/contracts.ts';
import { drawnFaces } from './drawnFaces.ts';

/**
 * The rule for the picture of a module, the same for every backend: the one its user added, else the face drawn from the
 * library or of the gear. A backend only says where it keeps the added ones.
 */
export function modulePictures(base: string, added: (path: string) => PictureAddress | undefined) {
  const drawn = drawnFaces(`${base}faces/`),
    gear = drawnFaces(`${base}faces/gear/`);
  return {
    /** Settles once the drawn faces are known; views ask for pictures at once. */
    ready: drawn.ready,
    /** The same for gear, whose sides are asked for like modules. */
    gearReady: gear.ready,
    of(module: Definition): PictureAddress | undefined {
      const path = module.panelAsset?.path;
      return (path ? added(path) : undefined) ?? drawn.of(module) ?? gear.of(module);
    },
  };
}
