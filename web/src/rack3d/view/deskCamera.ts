import type * as THREE from 'three';
import { SPEAKERS } from '../../generated/contracts.ts';
import { risenBacks } from '../../model/desk/risenBacks.ts';
import type { DeskScene } from '../../views/desk.ts';
import { backCorners } from '../desk/backReach.ts';
import type { CameraDirector } from './cameraDirector.ts';

/** Whether the speakers have a part in what is done on the desk, so that the view of the whole desk has to show them. */
export const speakersInUse = (desk: DeskScene | null | undefined): boolean =>
  !!desk && (!!desk.cableInHand || desk.cables.some(({ from, to }) => [from.thing, to.thing].includes(SPEAKERS)));

type Watched = {
  director: CameraDirector;
  /** Stands where the desk's own millimetres count from. */
  overlay: THREE.Object3D;
};

/** Where everything stands, once nothing is in the hand. */
const placesOf = (desk: DeskScene | null | undefined): string =>
  desk?.things.map(({ id, place }) => `${id}:${place.x}:${place.z}:${place.turn}`).join() ?? '';

/** Lets the camera follow what happens on the desk: things that stand elsewhere, and a back that keys fold up. */
export function createDeskCamera({ director, overlay }: Watched) {
  let shown: string | null = null,
    /** How things stood when the camera last took them in. */
    stood = '';
  return (before: DeskScene | null | undefined, next: DeskScene | null | undefined) => {
    // What was put elsewhere, or arrives after the first picture, may now be in front, where the view has to take it in.
    // Nothing else moves the camera: with a cable in the hand one is close to hit jacks.
    const stands = next?.inHand ? stood : placesOf(next);
    if (stands !== stood) director.refit();
    stood = stands;
    const keyed = next && !next.pointedBack && next.chosen?.on === 'jack' ? next.chosen.thing : null,
      raised = keyed && risenBacks(next!, []).includes(keyed) ? next!.things.find(thing => thing.id === keyed) : null;
    if (raised?.kind === 'gear' && raised.id !== shown) {
      director.unreveal();
      director.reveal(backCorners(raised).map(corner => corner.applyMatrix4(overlay.matrixWorld)));
      shown = raised.id;
    }
    // The camera stays where it is while the pointer only leaves: moving it then would take the jacks from under it.
    else if (shown && !raised && !next?.cableInHand) {
      director.unreveal();
      shown = null;
    }
  };
}
