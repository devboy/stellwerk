import type * as THREE from 'three';
import { SPEAKERS } from '../../generated/contracts.ts';
import type { DeskScene } from '../../views/desk.ts';
import { backCorners } from '../desk/flap.ts';
import type { CameraDirector } from './cameraDirector.ts';

/** Whether the speakers have a part in what is done on the desk, so that the view of the whole desk has to show them. */
export const speakersInUse = (desk: DeskScene | null | undefined): boolean =>
  !!desk && (!!desk.cableInHand || desk.cables.some(({ from, to }) => [from.thing, to.thing].includes(SPEAKERS)));

type Watched = {
  director: CameraDirector;
  /** Stands where the desk's own millimetres count from. */
  overlay: THREE.Object3D;
};

/** Lets the camera follow what happens on the desk: speakers that come into use, and a back that folds up. */
export function createDeskCamera({ director, overlay }: Watched) {
  let shown: string | null = null;
  return (before: DeskScene | null | undefined, next: DeskScene | null | undefined) => {
    if (speakersInUse(before) !== speakersInUse(next)) director.refit();
    const raised = next?.things.find(thing => thing.id === next.raised);
    if (raised?.kind === 'gear' && raised.id !== shown) {
      director.unreveal();
      director.reveal(backCorners(raised).map(corner => corner.applyMatrix4(overlay.matrixWorld)));
      shown = raised.id;
    }
    // The camera stays where it is while the pointer only leaves: moving it then would take the jacks from under it.
    else if (shown && !next?.cableInHand) {
      director.unreveal();
      shown = null;
    }
  };
}
